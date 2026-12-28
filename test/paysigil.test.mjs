import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as E from "../src/engine.js";

let bsc;
let employees;

beforeAll(async () => {
  await E.ensureSdk();
  bsc = JSON.parse(readFileSync(new URL("../public-config-bsc.json", import.meta.url), "utf8"));
  employees = [];
  for (const [name, role, amount] of [
    ["Marta Soler", "Lead Engineer", "4850"],
    ["Jonas Weber", "Product Designer", "3900"],
    ["Aiko Tanaka", "Data Analyst", "3450.75"],
  ]) {
    const id = await E.createIdentity(name);
    employees.push({ name, role, amount, payAddress: id.payAddress });
  }
});

describe("amounts", () => {
  it("parses decimal token amounts exactly", () => {
    expect(E.parseAmount("3450.75", 18)).toBe(345075n * 10n ** 16n);
    expect(E.formatAmount(345075n * 10n ** 16n, 18)).toBe("3,450.75");
  });
  it("rejects zero, negative and over-precise amounts", () => {
    expect(() => E.parseAmount("0", 18)).toThrow();
    expect(() => E.parseAmount("-1", 18)).toThrow();
    expect(() => E.parseAmount("1.1234567", 6)).toThrow();
  });
});

describe("AnomaPay pay addresses", () => {
  it("accepts a real SDK pay address and rejects a tampered one", async () => {
    const id = await E.createIdentity("judge");
    expect(id.payAddress).toHaveLength(184);
    const ok = E.inspectPayAddress(id.payAddress);
    expect(ok.ok).toBe(true);
    expect(ok.authorityKeyBytes).toBe(33);
    expect(ok.nullifierCommitmentBytes).toBe(32);
    const bad = id.payAddress.slice(0, -2) + (id.payAddress.endsWith("AA") ? "BB" : "AA");
    expect(E.inspectPayAddress(bad).ok).toBe(false);
  });
});

describe("payroll run", () => {
  it("builds one shielded output note per employee and balances the funding note", async () => {
    const token = bsc.tokens.find((t) => t.symbol === "USDT");
    const run = await E.buildPayrollRun({ chainConfig: bsc, token, employees, period: "2026-12", employerLabel: "Northwind Studio" });
    expect(run.chainId).toBe(56);
    expect(run.protocolAdapter.toLowerCase()).toBe(bsc.protocolAdapterAddress.toLowerCase());
    expect(run.slips).toHaveLength(3);
    expect(run.total).toBe("12,200.75");
    const sum = run.slips.reduce((a, s) => a + BigInt(s.amountUnits), 0n);
    expect(sum.toString()).toBe(run.totalUnits);
    for (const s of run.slips) {
      expect(BigInt(s.resource.quantity)).toBe(BigInt(s.amountUnits));
      expect(s.resource.logicRef.length).toBeGreaterThan(10);
      expect(E.recomputeResourceCommitment(s.resource)).toBe(s.resourceCommitment);
    }
  });

  it("refuses an invalid pay address", async () => {
    const token = bsc.tokens.find((t) => t.symbol === "USDT");
    await expect(E.buildPayrollRun({
      chainConfig: bsc,
      token,
      employees: [{ name: "Bad", role: "", amount: "10", payAddress: "not-a-pay-address" }],
    })).rejects.toThrow(/Bad/);
  });
});

describe("receipts", () => {
  async function issued() {
    const token = bsc.tokens.find((t) => t.symbol === "USDT");
    const run = await E.buildPayrollRun({ chainConfig: bsc, token, employees, period: "2026-12" });
    return { run, ...E.issueReceipts(run) };
  }

  it("issues receipts whose Merkle proofs verify", async () => {
    const { receipts, root } = await issued();
    expect(receipts).toHaveLength(3);
    for (const r of receipts) {
      expect(r.run.merkleRoot).toBe(root);
      const v = E.verifyReceipt(r);
      expect(v.checks.filter((c) => !c.ok)).toEqual([]);
      expect(v.ok).toBe(true);
    }
  });

  it("does not put other employees' salaries in a receipt", async () => {
    const { receipts } = await issued();
    const text = JSON.stringify(receipts[0]);
    expect(text).toContain("Marta Soler");
    expect(text).not.toContain("Jonas Weber");
    expect(text).not.toContain("Aiko Tanaka");
  });

  it("rejects a tampered amount", async () => {
    const { receipts } = await issued();
    const bad = structuredClone(receipts[1]);
    bad.slip.amountUnits = (BigInt(bad.slip.amountUnits) + 1n).toString();
    const v = E.verifyReceipt(bad);
    expect(v.ok).toBe(false);
    expect(v.checks.some((c) => !c.ok && /amount/i.test(c.name))).toBe(true);
  });

  it("rejects a swapped note opening", async () => {
    const { receipts } = await issued();
    const bad = structuredClone(receipts[0]);
    bad.slip.resource = receipts[1].slip.resource;
    expect(E.verifyReceipt(bad).ok).toBe(false);
  });

  it("rejects a broken Merkle proof", async () => {
    const { receipts } = await issued();
    const bad = structuredClone(receipts[2]);
    bad.merkleProof = bad.merkleProof.map((p) => p.replace(/.$/, p.endsWith("0") ? "1" : "0"));
    expect(E.verifyReceipt(bad).ok).toBe(false);
  });
});

describe("anchored demo receipts", () => {
  it("verifies every published demo receipt against the recorded anchor payload", () => {
    const receipts = JSON.parse(readFileSync(new URL("../public/demo-receipts.json", import.meta.url), "utf8"));
    const ev = JSON.parse(readFileSync(new URL("../evidence-anchor.json", import.meta.url), "utf8"));
    expect(receipts.length).toBe(4);
    for (const r of receipts) {
      expect(r.anchor.txHash).toBe(ev.txHash);
      const v = E.verifyReceipt(r, {
        anchorOnChain: { found: true, blockNumber: ev.blockNumber, input: ev.calldata, from: ev.from },
      });
      expect(v.checks.filter((c) => !c.ok)).toEqual([]);
    }
    const decoded = E.decodeAnchorCalldata(ev.calldata);
    expect(decoded.merkleRoot).toBe(receipts[0].run.merkleRoot);
    expect(decoded.runId).toBe("PS-2026-12-DEMO");
  });
});
