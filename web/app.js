import * as E from "../src/engine.js";

const CONFIG_URL = "https://pay.v2.prod.heliax.app/configuration/all";
const DEMO_TX = "0xd362683d52037d902430d8dff72652e84f1952fff7d2f0813ee2c32198a77ba2";

const state = {
  config: null,
  bsc: null,
  roster: [],
  run: null,
  receipts: [],
  selected: 0,
  identities: [],
};

const $ = (id) => document.getElementById(id);

function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  history.replaceState(null, "", "#" + name);
}

document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));
document.querySelectorAll("[data-nav]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); showView(a.dataset.nav); }));

function short(hex, n = 10) {
  if (!hex) return "—";
  return hex.length > n * 2 ? hex.slice(0, n) + "…" + hex.slice(-6) : hex;
}

function download(name, text) {
  const blob = new Blob([text], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function setError(id, msg) {
  const el = $(id);
  if (!msg) { el.hidden = true; el.textContent = ""; return; }
  el.hidden = false;
  el.textContent = msg;
}

async function loadConfig() {
  const res = await fetch(CONFIG_URL);
  if (!res.ok) throw new Error("AnomaPay configuration HTTP " + res.status);
  const json = await res.json();
  state.config = json;
  state.bsc = json.configurations.find((c) => c.chain === "bsc");
  if (!state.bsc) throw new Error("BNB Smart Chain is not in the live AnomaPay configuration");
  const sel = $("token");
  sel.innerHTML = "";
  const preferred = ["USDT", "USDC", "WBNB"];
  const tokens = [...state.bsc.tokens].sort((a, b) => {
    const ia = preferred.indexOf(a.symbol); const ib = preferred.indexOf(b.symbol);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.symbol.localeCompare(b.symbol);
  });
  for (const t of tokens) {
    const o = document.createElement("option");
    o.value = t.symbol;
    o.textContent = t.symbol + " · " + t.name;
    sel.appendChild(o);
  }
  $("netpill").textContent = "AnomaPay live · BSC " + state.bsc.chainId;
  renderNetwork();
}

function renderRoster() {
  const tb = document.querySelector("#roster tbody");
  tb.innerHTML = "";
  state.roster.forEach((row, i) => {
    const tr = document.createElement("tr");
    const check = row.payAddress ? E.inspectPayAddress(row.payAddress) : { ok: false, reason: "missing" };
    tr.innerHTML = `
      <td><input data-k="name" data-i="${i}" value="${escapeAttr(row.name)}" /></td>
      <td><input data-k="role" data-i="${i}" value="${escapeAttr(row.role)}" /></td>
      <td><input class="addr" data-k="payAddress" data-i="${i}" value="${escapeAttr(row.payAddress)}" /><div class="${check.ok ? "okdot" : "baddot"}">${check.ok ? "valid · " + check.fingerprint : escapeHtml(check.reason || "invalid")}</div></td>
      <td><input data-k="amount" data-i="${i}" value="${escapeAttr(row.amount)}" /></td>
      <td><button class="btn ghost" data-del="${i}" type="button">Remove</button></td>`;
    tb.appendChild(tr);
  });
  tb.querySelectorAll("input").forEach((inp) => inp.addEventListener("change", () => {
    state.roster[Number(inp.dataset.i)][inp.dataset.k] = inp.value;
    renderRoster();
    updateSums();
  }));
  tb.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
    state.roster.splice(Number(b.dataset.del), 1);
    renderRoster();
    updateSums();
  }));
  updateSums();
}

function escapeAttr(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
function escapeHtml(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

function selectedToken() {
  const sym = $("token").value;
  return state.bsc.tokens.find((t) => t.symbol === sym);
}

function updateSums() {
  $("sum-count").textContent = String(state.roster.length);
  const token = state.bsc ? selectedToken() : null;
  let total = 0n;
  let ok = true;
  if (token) {
    for (const r of state.roster) {
      try { total += E.parseAmount(r.amount || "0", Number(token.decimals)); } catch { ok = false; }
    }
    $("sum-total").textContent = ok ? E.formatAmount(total, Number(token.decimals)) + " " + token.symbol : "check amounts";
  }
}

async function loadDemoRoster() {
  setError("build-error", "");
  $("roster-status").textContent = "Creating demo AnomaPay identities…";
  const demo = [
    ["Marta Soler", "Lead Engineer", "4850"],
    ["Jonas Weber", "Product Designer", "3900"],
    ["Aiko Tanaka", "Data Analyst", "3450.75"],
    ["Diego Ramos", "Growth Lead", "3200"],
  ];
  state.roster = [];
  for (const [name, role, amount] of demo) {
    const id = await E.createIdentity(name);
    state.roster.push({ name, role, amount, payAddress: id.payAddress });
  }
  $("employer").value = "Northwind Studio";
  $("period").value = "2026-12";
  renderRoster();
  $("roster-status").textContent = "Demo roster loaded. Pay addresses were generated locally with the AnomaPay SDK.";
}

$("btn-demo").addEventListener("click", () => loadDemoRoster().catch((e) => setError("build-error", e.message)));
$("btn-add").addEventListener("click", async () => {
  const id = await E.createIdentity("new");
  state.roster.push({ name: "New employee", role: "Contractor", amount: "1000", payAddress: id.payAddress });
  renderRoster();
});
$("token").addEventListener("change", updateSums);

$("btn-csv-sample").addEventListener("click", () => {
  const lines = ["name,role,payAddress,amount", "Marta Soler,Lead Engineer,<AnomaPay pay address>,4850"];
  download("paysigil-roster-template.csv", lines.join("\n"));
});

$("csv").addEventListener("change", async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const start = rows[0]?.toLowerCase().includes("name") ? 1 : 0;
  const next = [];
  for (const line of rows.slice(start)) {
    const cols = splitCsv(line);
    if (cols.length < 4) continue;
    next.push({ name: cols[0], role: cols[1], payAddress: cols[2], amount: cols[3] });
  }
  if (!next.length) { setError("build-error", "CSV has no employee rows. Use name,role,payAddress,amount."); return; }
  state.roster = next;
  renderRoster();
  $("roster-status").textContent = `Imported ${next.length} rows from CSV.`;
  ev.target.value = "";
});

function splitCsv(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { q = !q; continue; }
    if (c === "," && !q) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

function renderRun() {
  const run = state.run;
  if (!run) return;
  $("run-empty").hidden = true;
  $("run-body").hidden = false;
  $("run-tag").textContent = run.runId;
  const rows = [
    ["Run", run.runId],
    ["Employer", run.employerLabel],
    ["Period", run.period],
    ["Chain", `${run.chain} (${run.chainId})`],
    ["Protocol adapter", run.protocolAdapter],
    ["Forwarder", run.forwarder],
    ["Token", `${run.token.symbol} · ${run.token.address}`],
    ["Total", `${run.total} ${run.token.symbol}`],
    ["Funding note", run.fundingNoteCommitment],
  ];
  $("run-kv").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join("");
  $("run-notes").innerHTML = run.slips.map((s) => `
    <div class="note">
      <strong>${escapeHtml(s.employeeId)} · ${escapeHtml(s.name)} · ${escapeHtml(s.amount)} ${escapeHtml(run.token.symbol)}</strong>
      <span>note ${short(s.resourceCommitment, 12)} · pay ${s.payAddressFingerprint}</span>
    </div>`).join("");
}

$("btn-build").addEventListener("click", async () => {
  setError("build-error", "");
  try {
    if (!state.bsc) throw new Error("Live AnomaPay configuration is not loaded yet");
    if (!state.roster.length) throw new Error("Add at least one employee");
    $("btn-build").disabled = true;
    const token = selectedToken();
    state.run = await E.buildPayrollRun({
      chainConfig: state.bsc,
      token,
      employees: state.roster,
      employerLabel: $("employer").value.trim() || "Employer",
      period: $("period").value.trim(),
    });
    state.receipts = [];
    renderRun();
    renderReceipts();
  } catch (e) {
    setError("build-error", e.message || String(e));
  } finally {
    $("btn-build").disabled = false;
  }
});

$("btn-issue").addEventListener("click", () => {
  if (!state.run) return;
  const issued = E.issueReceipts(state.run);
  state.receipts = issued.receipts;
  state.selected = 0;
  renderReceipts();
  showView("receipts");
});

$("btn-export-run").addEventListener("click", () => {
  if (!state.run) return;
  download(state.run.runId + ".json", JSON.stringify(state.run, null, 2));
});

function renderReceipts() {
  const list = $("receipt-list");
  $("receipt-count").textContent = String(state.receipts.length);
  if (!state.receipts.length) {
    list.innerHTML = '<p class="muted">No receipts yet. Build a payroll and issue receipts, or load the anchored demo.</p>';
    $("slip-preview").innerHTML = '<p class="muted">Select a receipt to preview the payslip an auditor would see.</p>';
    $("slip-tag").textContent = "None selected";
    return;
  }
  list.innerHTML = state.receipts.map((r, i) => `
    <button class="receipt-item ${i === state.selected ? "active" : ""}" data-r="${i}" type="button">
      <div><strong>${escapeHtml(r.slip.name)}</strong><span>${escapeHtml(r.slip.role || r.slip.employeeId)} · ${escapeHtml(r.run.runId)}</span></div>
      <div><strong>${escapeHtml(r.slip.amount)} ${escapeHtml(r.run.token.symbol)}</strong><span>${r.anchor ? "anchored" : "not anchored"}</span></div>
    </button>`).join("");
  list.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
    state.selected = Number(b.dataset.r);
    renderReceipts();
  }));
  renderSlip();
}

function renderSlip() {
  const r = state.receipts[state.selected];
  if (!r) return;
  $("slip-tag").textContent = r.slip.employeeId;
  const anchor = r.anchor
    ? `<a href="https://testnet.bscscan.com/tx/${r.anchor.txHash}" target="_blank" rel="noopener">${short(r.anchor.txHash, 12)}</a>`
    : "Not anchored on chain";
  $("slip-preview").innerHTML = `
    <p class="kicker">Paysigil receipt</p>
    <h3>${escapeHtml(r.slip.name)}</h3>
    <div class="muted">${escapeHtml(r.slip.role)} · ${escapeHtml(r.run.employerLabel)} · ${escapeHtml(r.run.period)}</div>
    <div class="amount">${escapeHtml(r.slip.amount)} ${escapeHtml(r.run.token.symbol)}</div>
    <dl class="kv">
      <dt>Employee</dt><dd>${escapeHtml(r.slip.employeeId)}</dd>
      <dt>Pay address</dt><dd>${escapeHtml(r.slip.payAddressFingerprint)}</dd>
      <dt>Note commitment</dt><dd>${escapeHtml(r.slip.resourceCommitment)}</dd>
      <dt>Leaf</dt><dd>${escapeHtml(r.leaf)}</dd>
      <dt>Payroll root</dt><dd>${escapeHtml(r.run.merkleRoot)}</dd>
      <dt>Proof steps</dt><dd>${(r.merkleProof || []).length}</dd>
      <dt>Anchor</dt><dd>${anchor}</dd>
    </dl>
    <p class="muted">This file discloses only this payslip. The other ${Math.max(0, r.run.employeeCount - 1)} lines are represented only by Merkle siblings.</p>`;
}

async function loadDemoReceipts() {
  const res = await fetch("./demo-receipts.json");
  if (!res.ok) throw new Error("Demo receipts missing");
  state.receipts = await res.json();
  state.selected = 0;
  renderReceipts();
  if (state.receipts[0]?.run?.merkleRoot) { const h = state.receipts[0].run.merkleRoot; $("hero-root").textContent = h.slice(0, 18) + "…" + h.slice(-8); $("hero-root").title = h; }
}

$("btn-load-demo-receipts").addEventListener("click", () => loadDemoReceipts().catch((e) => alert(e.message)));
$("btn-download-all").addEventListener("click", () => {
  if (!state.receipts.length) return;
  download("paysigil-receipts.json", JSON.stringify(state.receipts, null, 2));
});
$("btn-download-slip").addEventListener("click", () => {
  const r = state.receipts[state.selected];
  if (!r) return;
  download(`paysigil-${r.run.runId}-${r.slip.employeeId}.json`, JSON.stringify(r, null, 2));
});
$("btn-copy-slip").addEventListener("click", async () => {
  const r = state.receipts[state.selected];
  if (!r) return;
  await navigator.clipboard.writeText(JSON.stringify(r, null, 2));
  $("btn-copy-slip").textContent = "Copied";
  setTimeout(() => { $("btn-copy-slip").textContent = "Copy receipt JSON"; }, 1200);
});
$("btn-send-verify").addEventListener("click", () => {
  const r = state.receipts[state.selected];
  if (!r) return;
  $("verify-input").value = JSON.stringify(r, null, 2);
  showView("verify");
  verifyCurrent();
});

async function verifyCurrent() {
  setError("verify-error", "");
  const raw = $("verify-input").value.trim();
  if (!raw) { setError("verify-error", "Paste a receipt first."); return; }
  let receipt;
  try { receipt = JSON.parse(raw); } catch { setError("verify-error", "Receipt is not valid JSON."); return; }
  let anchorOnChain = null;
  if (receipt.anchor?.txHash) {
    try { anchorOnChain = await E.readAnchorTransaction(receipt.anchor.txHash); }
    catch (e) { anchorOnChain = { found: false, error: e.message }; }
  }
  const expected = $("expected-root").value.trim();
  const result = E.verifyReceipt(receipt, { anchorOnChain, expectedRoot: expected || undefined });
  $("verify-tag").textContent = result.ok ? "Valid" : "Rejected";
  $("verify-tag").style.color = result.ok ? "var(--ok)" : "var(--danger)";
  $("verify-result").innerHTML = result.checks.map((c) => `
    <div class="check ${c.ok ? "pass" : "fail"}">
      <div>${c.optional ? "○" : c.ok ? "✓" : "✕"}</div>
      <div><b>${escapeHtml(c.name)}</b><span>${escapeHtml(c.detail || "")}</span></div>
    </div>`).join("");
}

$("btn-verify").addEventListener("click", () => verifyCurrent());
$("btn-verify-demo").addEventListener("click", async () => {
  const res = await fetch("./demo-receipts.json");
  const demo = await res.json();
  const r = demo[0];
  $("verify-input").value = JSON.stringify(r, null, 2);
  await verifyCurrent();
});
$("verify-file").addEventListener("change", async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  $("verify-input").value = await file.text();
  await verifyCurrent();
  ev.target.value = "";
});
$("btn-tamper").addEventListener("click", async () => {
  try {
    const receipt = JSON.parse($("verify-input").value);
    const units = BigInt(receipt.slip.amountUnits);
    receipt.slip.amountUnits = (units + 1n).toString();
    receipt.slip.amount = "tampered";
    $("verify-input").value = JSON.stringify(receipt, null, 2);
    await verifyCurrent();
  } catch {
    setError("verify-error", "Load a receipt before tampering with it.");
  }
});

async function renderNetwork() {
  if (!state.bsc) return;
  const cards = $("net-cards");
  cards.innerHTML = '<div class="stat"><span>Reading BNB Smart Chain…</span><strong>…</strong></div>';
  let adapter = null;
  let anchor = null;
  try { adapter = await E.readProtocolAdapter(E.BSC_MAINNET_RPC, state.bsc.protocolAdapterAddress); } catch (e) { adapter = { error: e.message }; }
  try { anchor = await E.readAnchorTransaction(DEMO_TX); } catch (e) { anchor = { found: false, error: e.message }; }
  const items = [
    ["AnomaPay on BSC", `chain ${state.bsc.chainId} · ${state.bsc.enabled ? "enabled" : "disabled"}`, "Live configuration from pay.v2.prod.heliax.app"],
    ["Protocol adapter", state.bsc.protocolAdapterAddress, adapter?.deployed ? `code ${adapter.codeBytes} bytes · block ${adapter.blockNumber}` : (adapter?.error || "not read")],
    ["Transfer forwarder", state.bsc.forwarderAddress, "Used by the SDK to label shielded notes"],
    ["Demo payroll root", state.receipts[0]?.run?.merkleRoot || "load demo receipts", "Committed by the anchored demo run"],
    ["BSC testnet anchor", DEMO_TX, anchor?.found ? `block ${anchor.blockNumber} · status ${anchor.status}` : "not found"],
    ["Issuer", anchor?.from || "0x5B99Ad394FDCFbbB69692c8743fD3f16aa46A94D", "Calldata prefix PAYSIGIL1:"],
  ];
  cards.innerHTML = items.map(([t, v, s]) => `<div class="stat"><span>${escapeHtml(t)}</span><strong>${escapeHtml(v)}</strong><span>${escapeHtml(s)}</span></div>`).join("");
  const tb = document.querySelector("#token-table tbody");
  tb.innerHTML = state.bsc.tokens.map((t) => `<tr><td>${escapeHtml(t.symbol)}</td><td>${escapeHtml(t.name)}</td><td class="addr">${escapeHtml(t.address)}</td><td>${t.decimals}</td></tr>`).join("");
}
$("btn-refresh-net").addEventListener("click", () => renderNetwork());

async function boot() {
  await E.ensureSdk();
  const hash = location.hash.replace("#", "");
  if (["payroll", "receipts", "verify", "network"].includes(hash)) showView(hash);
  try {
    await loadConfig();
  } catch (e) {
    $("netpill").textContent = "AnomaPay configuration unavailable";
    setError("build-error", e.message);
  }
  try { await loadDemoReceipts(); } catch { /* demo optional */ }
  renderRoster();
  renderReceipts();
}
boot();
