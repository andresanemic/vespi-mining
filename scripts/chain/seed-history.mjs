// Anchors the signed steps of the demo's seeded history on testnet, once, with ordinary demo accounts
// (one per role) created at that moment in the Stellar CLI config dir. Their keys never enter the repo;
// their addresses are written to deployment.json (seedSigners), because the app reads anchored(signer, hash).
//
// Usage (from repo/scripts/chain):
//   node seed-history.mjs <config dir> --steps <steps.json> [--hasher <module.mjs>] [--send]
// steps.json: [{ "certificationId": "...", "step": "request" | "certify" | "validate", "at": "<ISO>" }, ...]
// Without --send it only prints each step's signer and receipt hash.
//
// The receipt hash must be the one the app computes for the same step. The app's function is
// `buildStepReceipt` (task A2); pass it with --hasher (a module exporting seededStepHash). Until it exists,
// the default below builds the receipt with the vendored kernel and the same four fields; A2's test
// «the seeded hash of a known step equals the value the seeding script computes» reconciles the two.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEPLOYMENT, REPO, contracts, readJson } from './lib.mjs';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: { steps: { type: 'string' }, hasher: { type: 'string' }, send: { type: 'boolean', default: false } },
});
const configDir = positionals[0];
if (!configDir || !o.steps) {
  console.error('usage: node seed-history.mjs <config dir> --steps <steps.json> [--hasher <module.mjs>] [--send]');
  process.exit(2);
}
const ROLE_OF_STEP = { request: 'operador', certify: 'instructor', validate: 'jefatura' };

/** Provisional: the kernel's receipt with the four fields of a step; its digest is the receipt hash. */
function kernelStepHash({ step, certificationId, signer, at }) {
  const { buildReceipt } = createRequire(import.meta.url)(path.join(REPO, 'app', 'src', 'lib', 'kernel', 'receipt.js'));
  const receipt = buildReceipt({
    operation: { id: certificationId, goal: step },
    capabilityId: 'vespi-mining.step',
    outcome: { status: 'verified' },
    evidence: { step, certificationId, signer },
    at,
  });
  return receipt.digest;
}
const seededStepHash = o.hasher ? (await import(pathToFileURL(path.resolve(o.hasher)).href)).seededStepHash : kernelStepHash;

const { sc, send } = contracts(configDir);
const steps = readJson(o.steps);
const d = readJson(DEPLOYMENT);
const identity = (role) => `demo-${role}`;
const signers = {};
for (const role of new Set(Object.values(ROLE_OF_STEP))) {
  if (o.send) {
    try { sc.run(['keys', 'address', identity(role)]); } catch { sc.run(['keys', 'generate', identity(role), '--network', 'testnet', '--fund']); }
    signers[role] = sc.address(identity(role));
  } else {
    try { signers[role] = sc.address(identity(role)); } catch { signers[role] = null; }
  }
}

const out = [];
for (const s of steps) {
  const role = ROLE_OF_STEP[s.step];
  if (!role) throw new Error(`unknown step ${s.step}`);
  const signer = signers[role];
  const hash = signer ? seededStepHash({ step: s.step, certificationId: s.certificationId, signer, at: s.at }) : null;
  const row = { ...s, role, signer, receiptHash: hash };
  if (o.send) {
    const r = await send(d.receiptAnchor, identity(role), 'anchor', { signer, receipt_hash: hash });
    row.tx = r.hash;
    row.status = r.status ?? r.error;
  }
  out.push(row);
  console.log(JSON.stringify(row));
}
if (o.send) {
  d.seedSigners = signers;
  writeFileSync(DEPLOYMENT, JSON.stringify(d, null, 2) + '\n');
}
console.log(JSON.stringify({ steps: out.length, sent: o.send, hasher: o.hasher ?? 'kernel (provisional)', signers }));
