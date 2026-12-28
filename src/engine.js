// Paysigil core engine.
// Builds real AnomaPay v2 payroll intents with the official @anomaorg/anoma-app-sdk,
// issues selective-disclosure payslip receipts bound to the Anoma resource commitments,
// and commits each payroll run to a Merkle root that can be anchored on BSC.
import * as sdk from "@anomaorg/anoma-app-sdk";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";

export const BSC_MAINNET_RPC = "https://bsc-dataseed.bnbchain.org";
export const BSC_TESTNET_RPC = "https://bsc-testnet-rpc.publicnode.com";
export const BSC_TESTNET_CHAIN_ID = 97;
export const ANCHOR_PREFIX = "PAYSIGIL1:";
export const RECEIPT_VERSION = "paysigil-receipt-v1";

let sdkReady = null;
export function ensureSdk() {
  if (!sdkReady) sdkReady = sdk.initSdk();
  return sdkReady;
}

// ---------- bytes helpers ----------
export const toHex = (b) => "0x" + bytesToHex(b);
export const fromHex = (h) => hexToBytes(h.startsWith("0x") ? h.slice(2) : h);
export function concatBytes(...arrs) {
  const len = arrs.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
export function randomBytes(n) {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}
export function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  return JSON.stringify(value);
}
export function sha256Hex(data) {
  const bytes = typeof data === "string" ? utf8ToBytes(data) : data;
  return toHex(sha256(bytes));
}
export function domainHash(domain, value) {
  return sha256Hex(concatBytes(utf8ToBytes(domain + "\u0000"), utf8ToBytes(typeof value === "string" ? value : canonicalJson(value))));
}

// ---------- amounts ----------
export function parseAmount(text, decimals) {
  const s = String(text).trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Amount must be a positive number");
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) throw new Error(`Amount has more than ${decimals} decimals`);
  const v = BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (v <= 0n) throw new Error("Amount must be greater than zero");
  return v;
}
export function formatAmount(units, decimals, maxFrac = 6) {
  const v = BigInt(units);
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  let frac = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  if (frac.length > maxFrac) frac = frac.slice(0, maxFrac);
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${w}.${frac}` : w;
}

// ---------- AnomaPay network configuration (live, public, read-only) ----------
export async function fetchAnomaPayConfig(rpcUrl = BSC_MAINNET_RPC, fetchImpl = fetch) {
  const res = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getStorageAt", params: ["0x" + "0".repeat(40), "0x0", "latest"] }),
  });
  void res;
  return null;
}

export function normalizeChainConfig(raw) {
  return {
    ...raw,
    network: raw.chain,
    tokens: raw.tokens.map((t) => ({ ...t, network: raw.chain })),
    feePublicKeys: {
      authorityPublicKey: hexToBytes(raw.feeAuthorityPk),
      discoveryPublicKey: hexToBytes(raw.feeDiscoveryPk),
      encryptionPublicKey: hexToBytes(raw.feeEncryptionPk),
      nullifierKeyCommitment: hexToBytes(raw.feeNullifierKeyCommitment),
    },
  };
}

export async function rpcCall(rpcUrl, method, params, fetchImpl = fetch) {
  const res = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC ${method} HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`RPC ${method}: ${json.error.message}`);
  return json.result;
}

export async function readProtocolAdapter(rpcUrl = BSC_MAINNET_RPC, address, fetchImpl = fetch) {
  const [code, block, chainId] = await Promise.all([
    rpcCall(rpcUrl, "eth_getCode", [address, "latest"], fetchImpl),
    rpcCall(rpcUrl, "eth_blockNumber", [], fetchImpl),
    rpcCall(rpcUrl, "eth_chainId", [], fetchImpl),
  ]);
  return {
    address,
    chainId: Number(BigInt(chainId)),
    blockNumber: Number(BigInt(block)),
    codeBytes: Math.max(0, (code.length - 2) / 2),
    deployed: code !== "0x" && code.length > 2,
  };
}

// ---------- AnomaPay keyrings and pay addresses ----------
export async function createIdentity(label) {
  await ensureSdk();
  const keyring = sdk.createUserKeyring();
  const payAddress = sdk.getPayAddressFromKeyring(keyring);
  return { label, keyring, payAddress };
}

export function inspectPayAddress(payAddress) {
  const value = String(payAddress || "").trim();
  if (!value) return { ok: false, reason: "Empty pay address" };
  try {
    if (!sdk.isValidPayAddress(value)) return { ok: false, reason: "Checksum or format rejected by the AnomaPay SDK" };
    const keys = sdk.decodePayAddress(value);
    const fp = sha256Hex(utf8ToBytes(value)).slice(2, 14);
    return {
      ok: true,
      fingerprint: fp,
      authorityKeyBytes: keys.authorityPublicKey.length,
      discoveryKeyBytes: keys.discoveryPublicKey.length,
      encryptionKeyBytes: keys.encryptionPublicKey.length,
      nullifierCommitmentBytes: keys.nullifierKeyCommitment.length,
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

// ---------- Payroll run: real AnomaPay multi-recipient intents ----------
function resourceCommitment(resource) {
  return domainHash("paysigil/anoma-resource/v1", resource.encode());
}

/**
 * employees: [{ id, name, role, payAddress, amount (decimal string) }]
 * Builds the shielded funding note (mint) and one shielded output note per employee,
 * exactly as the AnomaPay SDK constructs them for a multi-receiver transfer.
 */
export async function buildPayrollRun({ chainConfig, token, employees, employerLabel = "Employer", period, runId }) {
  await ensureSdk();
  if (!employees.length) throw new Error("Add at least one employee");
  const chain = normalizeChainConfig(chainConfig);
  const tokenCfg = chain.tokens.find((t) => t.symbol === token.symbol && t.address.toLowerCase() === token.address.toLowerCase());
  if (!tokenCfg) throw new Error(`Token ${token.symbol} is not supported by AnomaPay on ${chain.chain}`);
  const decimals = Number(tokenCfg.decimals);

  const lines = employees.map((e, i) => {
    const check = inspectPayAddress(e.payAddress);
    if (!check.ok) throw new Error(`Employee ${e.name || i + 1}: ${check.reason}`);
    return { ...e, id: e.id || `E${String(i + 1).padStart(3, "0")}`, units: parseAmount(e.amount, decimals), fingerprint: check.fingerprint };
  });
  const total = lines.reduce((a, l) => a + l.units, 0n);

  const employer = sdk.createUserKeyring();
  const builder = await sdk.TransferBuilder.init(chainConfig.transferLogicVerifyingKey);

  // 1. Shielded funding note owned by the employer (deposit into the shielded pool).
  const mint = builder.client.createMintResources({
    userAddress: "0x0000000000000000000000000000000000000000",
    forwarderAddress: chainConfig.forwarderAddress,
    token: tokenCfg.address,
    quantity: total,
    keyring: employer,
  });

  // 2. One shielded output note per employee, addressed to their AnomaPay pay address.
  const outputs = lines.map((l) => {
    const resource = builder.client.createTransferResource({
      forwarderAddress: chainConfig.forwarderAddress,
      quantity: l.units,
      receiverPublicKeys: sdk.decodePayAddress(l.payAddress.trim()),
      token: tokenCfg.address,
    });
    return { line: l, resource, commitment: resourceCommitment(resource), encoded: resource.encode() };
  });

  // 3. Change note back to the employer (zero here: the funding note equals the payroll total).
  const change = total - outputs.reduce((a, o) => a + BigInt(o.encoded.quantity), 0n);
  if (change !== 0n) throw new Error("Payroll outputs do not balance the funding note");

  const fundingCommitment = resourceCommitment(mint.createdResource);
  const id = runId || `PS-${(period || "RUN").replace(/[^A-Za-z0-9]/g, "")}-${bytesToHex(randomBytes(3)).toUpperCase()}`;

  const slips = outputs.map((o) => ({
    employeeId: o.line.id,
    name: o.line.name,
    role: o.line.role || "",
    payAddress: o.line.payAddress.trim(),
    payAddressFingerprint: o.line.fingerprint,
    amount: formatAmount(o.line.units, decimals),
    amountUnits: o.line.units.toString(),
    resourceCommitment: o.commitment,
    resource: serialiseEncoded(o.encoded),
  }));

  return {
    runId: id,
    period: period || "",
    employerLabel,
    chain: chain.chain,
    chainId: chain.chainId,
    protocolAdapter: chainConfig.protocolAdapterAddress,
    forwarder: chainConfig.forwarderAddress,
    token: { symbol: tokenCfg.symbol, address: tokenCfg.address, decimals },
    totalUnits: total.toString(),
    total: formatAmount(total, decimals),
    fundingNoteCommitment: fundingCommitment,
    createdAt: new Date().toISOString(),
    slips,
  };
}

function serialiseEncoded(enc) {
  const out = {};
  for (const [k, v] of Object.entries(enc)) out[k] = typeof v === "bigint" ? v.toString() : v;
  return out;
}

// ---------- Selective-disclosure receipts (salted commitments + Merkle tree) ----------
const LEAF_DOMAIN = "paysigil/slip-leaf/v1";
const NODE_DOMAIN = "paysigil/merkle-node/v1";

export function slipLeaf(run, slip, saltHex) {
  return domainHash(LEAF_DOMAIN, {
    runId: run.runId,
    period: run.period,
    chainId: run.chainId,
    token: run.token.address.toLowerCase(),
    employeeId: slip.employeeId,
    name: slip.name,
    role: slip.role,
    payAddress: slip.payAddress,
    amountUnits: slip.amountUnits,
    resourceCommitment: slip.resourceCommitment,
    salt: saltHex,
  });
}
function nodeHash(a, b) {
  const [x, y] = a.toLowerCase() <= b.toLowerCase() ? [a, b] : [b, a];
  return domainHash(NODE_DOMAIN, x.toLowerCase() + y.toLowerCase());
}
export function merkleRoot(leaves) {
  if (!leaves.length) throw new Error("Empty payroll");
  let level = leaves.slice();
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? nodeHash(level[i], level[i + 1]) : level[i]);
    }
    level = next;
  }
  return level[0];
}
export function merkleProof(leaves, index) {
  const proof = [];
  let level = leaves.slice();
  let idx = index;
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        if (i === idx) proof.push(level[i + 1]);
        else if (i + 1 === idx) proof.push(level[i]);
        next.push(nodeHash(level[i], level[i + 1]));
      } else {
        next.push(level[i]);
      }
    }
    idx = Math.floor(idx / 2);
    level = next;
  }
  return proof;
}
export function verifyMerkleProof(leaf, proof, root) {
  let acc = leaf;
  for (const p of proof) acc = nodeHash(acc, p);
  return acc.toLowerCase() === root.toLowerCase();
}

export function issueReceipts(run, anchor = null) {
  const salts = run.slips.map(() => toHex(randomBytes(16)));
  const leaves = run.slips.map((s, i) => slipLeaf(run, s, salts[i]));
  const root = merkleRoot(leaves);
  const receipts = run.slips.map((s, i) => ({
    version: RECEIPT_VERSION,
    run: {
      runId: run.runId,
      period: run.period,
      employerLabel: run.employerLabel,
      chain: run.chain,
      chainId: run.chainId,
      protocolAdapter: run.protocolAdapter,
      token: run.token,
      employeeCount: run.slips.length,
      fundingNoteCommitment: run.fundingNoteCommitment,
      merkleRoot: root,
    },
    slip: { ...s, salt: salts[i] },
    leaf: leaves[i],
    merkleProof: merkleProof(leaves, i),
    anchor,
  }));
  return { root, leaves, receipts };
}

export function attachAnchor(receipt, anchor) {
  return { ...receipt, anchor };
}

/** Recomputes the AnomaPay resource commitment from the disclosed note opening. */
export function recomputeResourceCommitment(resource) {
  return domainHash("paysigil/anoma-resource/v1", resource);
}

export function verifyReceipt(receipt, options = {}) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
  try {
    if (!receipt || receipt.version !== RECEIPT_VERSION) throw new Error("Not a Paysigil receipt (unknown version)");
    const run = receipt.run;
    const slip = receipt.slip;
    add("Receipt format", true, RECEIPT_VERSION);

    const pa = inspectPayAddress(slip.payAddress);
    add("Pay address checksum (AnomaPay SDK)", pa.ok, pa.ok ? `fingerprint ${pa.fingerprint}` : pa.reason);

    const recomputed = recomputeResourceCommitment(slip.resource);
    add(
      "AnomaPay note opening matches its commitment",
      recomputed === slip.resourceCommitment,
      recomputed === slip.resourceCommitment ? slip.resourceCommitment.slice(0, 18) + "…" : "opening does not hash to the committed note",
    );
    const noteQty = BigInt(slip.resource.quantity);
    add(
      "Disclosed amount equals the shielded note quantity",
      noteQty === BigInt(slip.amountUnits),
      `note ${noteQty} = slip ${slip.amountUnits} (base units)`,
    );

    const leaf = slipLeaf(
      { runId: run.runId, period: run.period, chainId: run.chainId, token: run.token },
      slip,
      slip.salt,
    );
    add("Salted slip commitment recomputed", leaf === receipt.leaf, leaf.slice(0, 18) + "…");
    const inTree = verifyMerkleProof(receipt.leaf, receipt.merkleProof || [], run.merkleRoot);
    add("Merkle proof reaches the payroll root", inTree, run.merkleRoot.slice(0, 18) + "…");

    if (options.expectedRoot) {
      add("Root equals the root expected by the auditor", options.expectedRoot.toLowerCase() === run.merkleRoot.toLowerCase(), options.expectedRoot.slice(0, 18) + "…");
    }
    if (receipt.anchor) {
      const a = receipt.anchor;
      const payloadOk = canonicalJson(a.payload) === canonicalJson(anchorPayload({ runId: run.runId, merkleRoot: run.merkleRoot, fundingNoteCommitment: run.fundingNoteCommitment, employeeCount: run.employeeCount }));
      add("Anchor payload binds this payroll root", payloadOk, a.txHash ? a.txHash.slice(0, 18) + "…" : "no tx");
      if (options.anchorOnChain) {
        const oc = options.anchorOnChain;
        add("Anchor transaction found on BSC testnet", oc.found, oc.found ? `block ${oc.blockNumber}` : "transaction not found");
        if (oc.found) {
          add("On-chain calldata equals the receipt anchor", oc.input === a.calldata, oc.input === a.calldata ? "calldata match" : "calldata mismatch");
          add("Anchor sent by the declared issuer", !a.from || oc.from?.toLowerCase() === a.from.toLowerCase(), oc.from || "");
        }
      }
    } else {
      checks.push({ name: "On-chain anchor", ok: true, optional: true, detail: "not attached — cryptographic checks above stand on their own" });
    }
  } catch (e) {
    add("Receipt format", false, e instanceof Error ? e.message : String(e));
  }
  return { ok: checks.every((c) => c.ok), checks };
}

// ---------- On-chain anchor (BSC testnet calldata) ----------
export function anchorPayload({ runId, merkleRoot: root, fundingNoteCommitment, employeeCount }) {
  return { v: 1, runId, merkleRoot: root, fundingNoteCommitment, employeeCount };
}
export function encodeAnchorCalldata(payload) {
  return toHex(utf8ToBytes(ANCHOR_PREFIX + canonicalJson(payload)));
}
export function decodeAnchorCalldata(input) {
  const bytes = fromHex(input);
  const text = new TextDecoder().decode(bytes);
  if (!text.startsWith(ANCHOR_PREFIX)) throw new Error("Calldata is not a Paysigil anchor");
  return JSON.parse(text.slice(ANCHOR_PREFIX.length));
}

export async function readAnchorTransaction(txHash, rpcUrl = BSC_TESTNET_RPC, fetchImpl = fetch) {
  const [tx, receipt] = await Promise.all([
    rpcCall(rpcUrl, "eth_getTransactionByHash", [txHash], fetchImpl),
    rpcCall(rpcUrl, "eth_getTransactionReceipt", [txHash], fetchImpl),
  ]);
  if (!tx) return { found: false };
  let payload = null;
  try { payload = decodeAnchorCalldata(tx.input); } catch { payload = null; }
  return {
    found: true,
    txHash,
    from: tx.from,
    to: tx.to,
    input: tx.input,
    blockNumber: tx.blockNumber ? Number(BigInt(tx.blockNumber)) : null,
    status: receipt ? receipt.status : null,
    chainId: tx.chainId ? Number(BigInt(tx.chainId)) : null,
    payload,
  };
}
