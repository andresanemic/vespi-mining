// Prints until when the demo's contracts and data live on testnet, and passes only if all of it outlives
// 2027-01-15 (the evaluation runs until 2026-12-29).
//
// Usage: node read-ttl.mjs <stellar config dir> [--anchored <signer>:<receipt hash>] [--root <issuer>] [--period <period id hex>]
// Reads instance and code of receipt_anchor and crew_gate (from deployment.json) and, when given, one anchored
// pair, one issuer root and one period. The date is estimated from the average ledger time over the last
// 100,000 ledgers, read from Horizon.
import { parseArgs } from 'node:util';
import { DEPLOYMENT, readJson } from './lib.mjs';
import { HORIZON, cli } from './tw.mjs';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: { anchored: { type: 'string' }, root: { type: 'string' }, period: { type: 'string' }, deadline: { type: 'string', default: '2027-01-15T00:00:00Z' } },
});
const configDir = positionals[0];
if (!configDir) {
  console.error('usage: node read-ttl.mjs <config dir> [--anchored <signer>:<hash>] [--root <issuer>] [--period <id hex>]');
  process.exit(2);
}
const sc = cli(configDir);
const d = readJson(DEPLOYMENT);
const fetchJson = (args) => JSON.parse(sc.run(['ledger', 'entry', 'fetch', ...args, '--network', 'testnet', '--output', 'json']));
const keyXdr = (json) => sc.run(['xdr', 'encode', '--type', 'ScVal', '--input', 'json', '--output', 'single-base64'], JSON.stringify(json));

const latest = await (await fetch(`${HORIZON}/ledgers?order=desc&limit=1`)).json();
const top = latest._embedded.records[0];
const back = await (await fetch(`${HORIZON}/ledgers/${top.sequence - 100000}`)).json();
const secondsPerLedger = (Date.parse(top.closed_at) - Date.parse(back.closed_at)) / 1000 / 100000;
const when = (liveUntil) => new Date(Date.parse(top.closed_at) + (liveUntil - top.sequence) * secondsPerLedger * 1000).toISOString();

const rows = [];
const add = (what, liveUntil) => rows.push({ what, liveUntil, ledgersLeft: liveUntil - top.sequence, estimatedUntil: when(liveUntil), ok: Date.parse(when(liveUntil)) > Date.parse(o.deadline) });

for (const [name, id] of [['receipt_anchor', d.receiptAnchor], ['crew_gate', d.crewGate]]) {
  const inst = fetchJson(['contract-data', '--contract', id, '--instance']).entries[0];
  add(`${name} instance`, inst.liveUntilLedgerSeq);
  const wasm = inst.val.contract_data.val.contract_instance.executable.wasm;
  add(`${name} code`, fetchJson(['contract-code', '--wasm-hash', wasm]).entries[0].liveUntilLedgerSeq);
}
if (o.anchored) {
  const [signer, hash] = o.anchored.split(':');
  const k = keyXdr({ vec: [{ address: signer }, { bytes: hash }] });
  add(`anchored pair ${signer.slice(0, 6)}…:${hash.slice(0, 8)}…`, fetchJson(['contract-data', '--contract', d.receiptAnchor, '--key-xdr', k, '--durability', 'persistent']).entries[0].liveUntilLedgerSeq);
}
if (o.root) {
  const k = keyXdr({ vec: [{ symbol: 'Root' }, { address: o.root }] });
  add(`root of ${o.root.slice(0, 6)}…`, fetchJson(['contract-data', '--contract', d.crewGate, '--key-xdr', k, '--durability', 'persistent']).entries[0].liveUntilLedgerSeq);
}
if (o.period) {
  const k = keyXdr({ vec: [{ symbol: 'Period' }, { bytes: o.period }] });
  add(`period ${o.period.slice(0, 8)}…`, fetchJson(['contract-data', '--contract', d.crewGate, '--key-xdr', k, '--durability', 'persistent']).entries[0].liveUntilLedgerSeq);
}

const pass = rows.every((r) => r.ok);
console.log(JSON.stringify({ latestLedger: top.sequence, closedAt: top.closed_at, secondsPerLedger: Number(secondsPerLedger.toFixed(3)), deadline: o.deadline, rows, pass }, null, 1));
process.exit(pass ? 0 : 1);
