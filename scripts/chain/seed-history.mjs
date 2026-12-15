// Anchors the signed steps of the demo's seeded history on testnet, once, with ordinary demo accounts
// (one per role) created at that moment in the Stellar CLI config dir. Their keys never enter the repo;
// their addresses are written to deployment.json (seedSigners), because the app reads anchored(signer, hash).
//
// Usage (from repo/scripts/chain):
//   node seed-history.mjs --steps <steps.json> --config-dir <dir> [--send]
//   node seed-history.mjs --steps <steps.json> --signers '<{"operador":"G…","instructor":"G…","jefatura":"G…"}>'
// steps.json: [{ "certificationId": "...", "step": "request" | "certify" | "validate", "at": "<ISO>" }, ...]
// Without --send it only prints each step's signer and receipt hash. --signers is a dry run with given
// addresses and needs no Stellar CLI and no install in scripts/chain: lib.mjs is loaded only with --config-dir.
// With --send each pair already anchored is skipped, each sent pair is read back, and the run stops with
// exit 1 at the first pair that did not land, without writing seedSigners.
//
// Each hash comes from seededStepHash in app/src/lib/chain/seeded.ts: the same function the app uses to
// recompute the seeded hashes and read them back from the chain.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { anchorSteps } from './seed-steps.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEPLOYMENT = path.join(REPO, 'app', 'src', 'lib', 'chain', 'deployment.json');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

const { values: o } = parseArgs({
  options: { steps: { type: 'string' }, 'config-dir': { type: 'string' }, signers: { type: 'string' }, send: { type: 'boolean', default: false } },
});
if (!o.steps || (!o['config-dir'] && !o.signers) || (o.send && !o['config-dir'])) {
  console.error('usage: node seed-history.mjs --steps <steps.json> (--config-dir <dir> [--send] | --signers <json>)');
  process.exit(2);
}
const { seededStepHash, ROLE_OF_STEP } = await import(pathToFileURL(path.join(REPO, 'app', 'src', 'lib', 'chain', 'seeded.ts')).href);

const steps = readJson(o.steps);
const identity = (role) => `demo-${role}`;
let signers;
let chain = null;
if (o.signers) {
  signers = JSON.parse(o.signers);
} else {
  const { contracts } = await import('./lib.mjs');
  chain = contracts(o['config-dir']);
  signers = {};
  for (const role of new Set(Object.values(ROLE_OF_STEP))) {
    try { chain.sc.run(['keys', 'address', identity(role)]); } catch {
      if (!o.send) throw new Error(`${identity(role)} does not exist; create it with --send or pass --signers`);
      chain.sc.run(['keys', 'generate', identity(role), '--network', 'testnet', '--fund']);
    }
    signers[role] = chain.sc.address(identity(role));
  }
}

const d = readJson(DEPLOYMENT);
let out = steps.map((s) => {
  const { signer, hash } = seededStepHash({ certificationId: s.certificationId, step: s.step, at: s.at }, signers);
  return { ...s, role: ROLE_OF_STEP[s.step], signer, receiptHash: hash };
});
if (o.send) {
  const r = await anchorSteps(out, {
    isAnchored: async (row) => chain.call(d.receiptAnchor, identity(row.role), 'anchored', { signer: row.signer, receipt_hash: row.receiptHash }, { send: false }) === true,
    send: (row) => chain.send(d.receiptAnchor, identity(row.role), 'anchor', { signer: row.signer, receipt_hash: row.receiptHash }),
  });
  for (const row of r.rows) console.log(JSON.stringify(row));
  if (!r.ok) {
    console.error(`seeding stopped: ${r.failed.certificationId} ${r.failed.step} did not land (${r.failed.status}); seedSigners not written`);
    process.exit(1);
  }
  out = r.rows;
} else {
  for (const row of out) console.log(JSON.stringify(row));
}
if (o.send) {
  d.seedSigners = signers;
  writeFileSync(DEPLOYMENT, JSON.stringify(d, null, 2) + '\n');
}
console.log(JSON.stringify({ steps: out.length, sent: o.send, signers }));
