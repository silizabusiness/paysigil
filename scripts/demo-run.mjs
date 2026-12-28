import './node-wasm-shim.mjs';
import { writeFileSync } from 'node:fs';
const E = await import('../src/engine.js');
const cfg = await (await fetch('https://pay.v2.prod.heliax.app/configuration/all')).json();
const bsc = cfg.configurations.find((c) => c.chain === 'bsc');
writeFileSync('public-config-bsc.json', JSON.stringify(bsc, null, 2));
const roster = [
  ['Marta Soler', 'Lead Engineer', '4850'],
  ['Jonas Weber', 'Product Designer', '3900'],
  ['Aiko Tanaka', 'Data Analyst', '3450.75'],
  ['Diego Ramos', 'Growth Lead', '3200'],
];
const employees = [];
for (const [name, role, amount] of roster) {
  const id = await E.createIdentity(name);
  employees.push({ name, role, amount, payAddress: id.payAddress });
}
const usdt = bsc.tokens.find((t) => t.symbol === 'USDT');
const run = await E.buildPayrollRun({ chainConfig: bsc, token: usdt, period: '2026-12', employerLabel: 'Northwind Studio', employees, runId: 'PS-2026-12-DEMO' });
const issued = E.issueReceipts(run);
writeFileSync('demo-run.json', JSON.stringify({ run, merkleRoot: issued.root, leaves: issued.leaves }, null, 2));
writeFileSync('demo-receipts.json', JSON.stringify(issued.receipts, null, 2));
console.log('run', run.runId, 'total', run.total, 'root', issued.root);
