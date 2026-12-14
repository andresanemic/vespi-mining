// Deploys crew_gate once, on testnet, with the verification key and a receipt_anchor address fixed in its
// constructor, and refuses the deployment unless every check passes:
//   1. the local wasm has the expected SHA-256, and the anchor on the network runs the expected anchor wasm;
//   2. the key passed is the vectors' key, whose file hash is the one recorded (vkSha256);
//   3. the wasm downloaded from the network has the expected SHA-256;
//   4. the instance storage read back holds exactly that key and that anchor;
//   5. instance and code live 1,000,000 ledgers;
//   6. a proof the circuit makes for this address and the gate passes `check`, and an altered one does not.
// Only then, with --write-deployment, crewGate goes into app/src/lib/chain/deployment.json.
//
// Usage (from repo/scripts/chain):
//   node deploy-crew-gate.mjs --config-dir <dir> --source <identity> --issuer <identity> --wasm <crew_gate.wasm>
//        --expect-wasm <sha256> --anchor <C...> --expect-anchor-wasm <sha256> --evidence <file.json> [--write-deployment]
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { extendContract } from './extend-ttl.mjs';
import { DEPLOYMENT, TTL, circuit, contracts, readJson, sha256File, verificationKeyArg } from './lib.mjs';

const { values: o } = parseArgs({
  options: {
    'config-dir': { type: 'string' }, source: { type: 'string' }, issuer: { type: 'string' }, wasm: { type: 'string' },
    'expect-wasm': { type: 'string' }, anchor: { type: 'string' }, 'expect-anchor-wasm': { type: 'string' },
    evidence: { type: 'string' }, 'write-deployment': { type: 'boolean', default: false },
  },
});
for (const k of ['config-dir', 'source', 'issuer', 'wasm', 'expect-wasm', 'anchor', 'expect-anchor-wasm', 'evidence']) {
  if (!o[k]) { console.error(`missing --${k}`); process.exit(2); }
}
const evidence = { at: new Date().toISOString(), network: 'testnet', checks: {} };
const fail = (why) => {
  evidence.result = 'REFUSED';
  evidence.reason = why;
  writeFileSync(o.evidence, JSON.stringify(evidence, null, 2) + '\n');
  console.error('deployment refused:', why);
  process.exit(1);
};
const { sc, call, send } = contracts(o['config-dir']);
const fetchWasmSha = (args) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wasm-'));
  try {
    const file = path.join(dir, 'c.wasm');
    sc.run(['contract', 'fetch', ...args, '--network', 'testnet', '-o', file]);
    return sha256File(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// 1. Local wasm and the anchor on the network.
const localSha = sha256File(o.wasm);
evidence.checks.localWasm = { sha256: localSha, expected: o['expect-wasm'], ok: localSha === o['expect-wasm'] };
if (!evidence.checks.localWasm.ok) fail('local crew_gate wasm hash');
const anchorSha = fetchWasmSha(['--id', o.anchor]);
evidence.checks.anchorOnNetwork = { id: o.anchor, wasmSha256: anchorSha, expected: o['expect-anchor-wasm'], ok: anchorSha === o['expect-anchor-wasm'] };
if (!evidence.checks.anchorOnNetwork.ok) fail('the anchor on the network does not run the expected wasm');

// 2. The key.
const vk = verificationKeyArg();
evidence.checks.key = { vkSha256: vk.vkSha256, ok: true };
if (o['write-deployment']) {
  const d = readJson(DEPLOYMENT);
  evidence.checks.key.deploymentVkSha256 = d.vkSha256;
  evidence.checks.key.ok = d.vkSha256 === vk.vkSha256 && d.receiptAnchor === o.anchor;
  if (!evidence.checks.key.ok) fail('deployment.json disagrees on vkSha256 or receiptAnchor');
}

// Deploy.
const out = sc.run(['contract', 'deploy', '--wasm', o.wasm, '--source-account', o.source, '--network', 'testnet', '--', '--vk', vk.json, '--anchor', o.anchor]);
const id = out.split(/\s+/).pop();
if (!/^C[A-Z2-7]{55}$/.test(id)) fail(`no contract id in the deploy output: ${out.slice(0, 200)}`);
evidence.crewGate = id;
console.log('deployed', id);

// 3. The wasm the network runs.
const netSha = fetchWasmSha(['--id', id]);
evidence.checks.wasmOnNetwork = { sha256: netSha, ok: netSha === o['expect-wasm'] };
if (!evidence.checks.wasmOnNetwork.ok) fail('the network runs another wasm');

// 4. The constructor's key and anchor, read back from the instance storage.
const inst = JSON.parse(sc.run(['ledger', 'entry', 'fetch', 'contract-data', '--contract', id, '--instance', '--network', 'testnet', '--output', 'json']));
const storage = JSON.stringify(inst.entries[0].val.contract_data.val.contract_instance.storage);
const vkParts = JSON.parse(vk.json);
const want = [vkParts.alpha, vkParts.beta, vkParts.gamma, vkParts.delta, ...vkParts.ic];
evidence.checks.instanceStorage = {
  anchor: storage.includes(o.anchor),
  keyParts: want.filter((h) => storage.toLowerCase().includes(h.toLowerCase())).length,
  keyPartsExpected: want.length,
};
evidence.checks.instanceStorage.ok = evidence.checks.instanceStorage.anchor && evidence.checks.instanceStorage.keyParts === want.length;
if (!evidence.checks.instanceStorage.ok) fail('instance storage does not hold the key and the anchor');

// 5. Lifetime.
const ttl = extendContract(o['config-dir'], o.source, id);
evidence.checks.ttl = { ...ttl, ok: ttl.instanceLiveUntil - ttl.latestLedger >= TTL - 50 && ttl.codeLiveUntil - ttl.latestLedger >= TTL - 50 };
if (!evidence.checks.ttl.ok) fail('instance or code lives less than 1,000,000 ledgers');

// 6. A real proof through `check`, at the demo gate, for an issuer that publishes the vectors' tree.
const c = await circuit();
try {
  const issuer = sc.address(o.issuer);
  // A test receipt of this check, anchored under the check issuer.
  const receipt = createHash('sha256').update(`deploy check ${id}`).digest('hex');
  const issued = await send(id, o.issuer, 'issue', { issuer, new_root: c.rootHex, receipt_hash: receipt });
  evidence.checks.issue = { hash: issued.hash, status: issued.status ?? null, ok: issued.ok && issued.status === 'SUCCESS' };
  if (!evidence.checks.issue.ok) fail(`issue for the check failed: ${issued.error ?? issued.status}`);
  const p = await c.prove(0, c.tree, c.gateContext(id, 'ramp-1', 20261207));
  const args = { issuer, gate: 'ramp-1', equipo: 1, mascara: 15, fecha: 20261207, proof: p.proof };
  const valid = call(id, o.source, 'check', { ...args, nullifier: p.nullifier }, { send: false });
  const other = await c.prove(1, c.tree, c.gateContext(id, 'ramp-1', 20261207));
  const altered = call(id, o.source, 'check', { ...args, nullifier: other.nullifier }, { send: false });
  evidence.checks.check = { valid, altered, ok: valid === true && altered === false };
  if (!evidence.checks.check.ok) fail('the vector proof does not pass check, or an altered one does');
} finally {
  await c.terminate();
}

evidence.result = 'OK';
writeFileSync(o.evidence, JSON.stringify(evidence, null, 2) + '\n');
if (o['write-deployment']) {
  const d = readJson(DEPLOYMENT);
  d.crewGate = id;
  d.crewGateWasmSha256 = netSha;
  writeFileSync(DEPLOYMENT, JSON.stringify(d, null, 2) + '\n');
  console.log('deployment.json: crewGate =', id);
}
console.log(JSON.stringify(evidence.checks, null, 1));
