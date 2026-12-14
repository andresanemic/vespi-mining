// Behaviour of the validity circuit and of the artifacts the app and the contracts consume.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import * as snarkjs from 'snarkjs';
import {
  PRIVATE_INPUTS, PUBLIC_ORDER, ROOT, compile, contractStrKey, decodeContractStrKey, gateContext, paths, periodContext, periodIdOf, poseidon,
  readSym, sha256Hex, stringify, witnessOf,
} from '../scripts/lib.mjs';
import { terminateCurves } from '../scripts/lib.mjs';
import { contexts, demoCredentials, demoTree, inputsFor } from '../scripts/fixture.mjs';
import { toSorobanProof, toSorobanVk } from '../scripts/formats.mjs';

let creds, tree, valid, strictSym, vk;

before(async () => {
  creds = await demoCredentials();
  tree = await demoTree(creds);
  valid = await inputsFor(creds[0], tree, contexts().period);
  strictSym = readSym(paths.strict.sym);
  vk = JSON.parse(readFileSync(paths.keys.vk, 'utf8'));
});

after(terminateCurves);

test('public signals come out in order root, equipo, mascara, fechaControl, contexto, nullifier', async () => {
  const info = await snarkjs.r1cs.info(paths.strict.r1cs);
  assert.equal(info.nOutputs, 0);
  assert.equal(info.nPubInputs, 6);
  PUBLIC_ORDER.forEach((name, i) => assert.equal(strictSym.get(`main.${name}`), i + 1, name));
  const { publicSignals } = await snarkjs.groth16.fullProve(stringify(valid), paths.served.wasm, paths.served.zkey);
  assert.deepEqual(publicSignals, PUBLIC_ORDER.map((n) => valid[n].toString()));
});

test('no pause or leave field is an input of the circuit', async () => {
  // Inputs are wires 1..(public + private); everything after them is internal.
  const info = await snarkjs.r1cs.info(paths.strict.r1cs);
  const last = info.nPubInputs + info.nPrvInputs;
  const names = new Set();
  for (const [name, wire] of strictSym) if (wire >= 1 && wire <= last && /^main\.[A-Za-z]+(\[\d+\])?$/.test(name)) names.add(name.slice(5).replace(/\[\d+\]$/, ''));
  assert.deepEqual([...names].sort(), [...PUBLIC_ORDER, ...PRIVATE_INPUTS].sort());
  for (const n of names) assert.doesNotMatch(n, /pause|pausa|leave|permiso|licencia|cuidado|parental/i);
});

function inspectOutput(source) {
  const dir = mkdtempSync(path.join(tmpdir(), 'inspect-'));
  try {
    return compile(source, dir, ['--r1cs', '--inspect']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('control: the --inspect check sees the warning of a circuit that has one', () => {
  assert.match(inspectOutput(path.join(ROOT, 'test', 'fixtures', 'warns.circom')), /warning/i);
});

test('circom --inspect reports no warnings', () => {
  const out = inspectOutput(paths.source);
  assert.doesNotMatch(out, /warning/i, out);
});

test('valid witness proves and verifies; an altered public signal does not', async () => {
  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(stringify(valid), paths.served.wasm, paths.served.zkey);
  const ms = Math.round(performance.now() - t0);
  console.log(`# proof generated in ${ms} ms`);
  assert.equal(await snarkjs.groth16.verify(vk, publicSignals, proof), true);
  const altered = publicSignals.slice();
  altered[1] = '2';
  assert.equal(await snarkjs.groth16.verify(vk, altered, proof), false);
});

test('vk.sha256 matches the committed key and the key inside the served zkey', async () => {
  const bytes = readFileSync(paths.keys.vk);
  const line = readFileSync(paths.keys.vkSha, 'utf8').trim();
  assert.equal(line, `${sha256Hex(bytes)}  verification_key.json`);
  const exported = await snarkjs.zKey.exportVerificationKey(paths.served.zkey);
  assert.deepEqual(JSON.parse(JSON.stringify(exported)), vk);
});

test('the served wasm is the current compile of vigencia.circom', () => {
  assert.equal(sha256Hex(readFileSync(paths.served.wasm)), sha256Hex(readFileSync(paths.strict.wasm)));
});

test('periodContext takes the period id only as 32 bytes in a Buffer', () => {
  const crewGate = 'CDB5XX5DQS5FZJGY27AE3EDXM4ZT5ABVP7GCOLAVM7ESNCBTMTBMRFUG';
  const id = periodIdOf(crewGate, 0);
  assert.equal(typeof periodContext(crewGate, id), 'bigint');
  for (const [what, bad] of [
    ['a 32-character string', 'x'.repeat(32)],
    ['the id as 64 hex characters', id.toString('hex')],
    ['a BigInt', 7n],
    ['31 bytes', id.subarray(0, 31)],
    ['33 bytes', Buffer.concat([id, Buffer.alloc(1)])],
    ['a plain array of 32 numbers', [...id]],
  ]) {
    assert.throws(() => periodContext(crewGate, bad), /period id/, what);
  }
});

test('the contract address encoder round-trips a known testnet contract', () => {
  const known = 'CDB5XX5DQS5FZJGY27AE3EDXM4ZT5ABVP7GCOLAVM7ESNCBTMTBMRFUG';
  assert.equal(contractStrKey(decodeContractStrKey(known)), known);
});

test("the vectors' period id is the full sha256 of their escrow and milestone", () => {
  const v = JSON.parse(readFileSync(paths.vectors, 'utf8'));
  assert.equal(typeof v.escrow, 'string');
  assert.equal(v.periodId, undefined, 'the truncated 8-byte id is gone');
  // The documented layout, by hand: sha256(escrow ASCII || hito u32 BE), all 32 bytes.
  const h = Buffer.alloc(4);
  h.writeUInt32BE(Number(v.hito));
  const digest = createHash('sha256').update(Buffer.concat([Buffer.from(v.escrow, 'ascii'), h])).digest();
  assert.equal(v.periodIdHex, digest.toString('hex'));
  assert.equal(periodIdOf(v.escrow, Number(v.hito)).toString('hex'), v.periodIdHex);
  // The payment context takes the 32 bytes of the id.
  const ctx = createHash('sha256')
    .update(Buffer.concat([Buffer.from(v.crewGate, 'ascii'), Buffer.from('period', 'ascii'), digest]))
    .digest();
  ctx[0] = 0;
  assert.equal(v.contextsHex.period, ctx.toString('hex'));
});

test('every circuit value in the vectors is a decimal string; only indices and depth are numbers', () => {
  const v = JSON.parse(readFileSync(paths.vectors, 'utf8'));
  const numbers = [];
  const walk = (x, at) => {
    if (typeof x === 'number' && !/(^|\.)(index|credentialIndex|depth)$/.test(at)) numbers.push(at);
    else if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${at}[${i}]`));
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, at ? `${at}.${k}` : k);
  };
  walk(v, '');
  assert.deepEqual(numbers, []);
});

test('the shared vectors reproduce: two leaves of the same tree, contexts, proofs and encodings', async () => {
  assert.ok(existsSync(paths.vectors), 'vectors file exists');
  const v = JSON.parse(readFileSync(paths.vectors, 'utf8'));
  assert.equal(v.vkSha256, sha256Hex(readFileSync(paths.keys.vk)));
  assert.equal(BigInt(v.contexts.period), periodContext(v.crewGate, Buffer.from(v.periodIdHex, 'hex')));
  assert.equal(BigInt(v.contexts.gate), gateContext(v.crewGate, v.gate, Number(v.fechaControl)));
  assert.equal(v.contextsHex.period, BigInt(v.contexts.period).toString(16).padStart(64, '0'));
  assert.equal(v.contextsHex.gate, BigInt(v.contexts.gate).toString(16).padStart(64, '0'));
  assert.deepEqual(v.soroban.vk, toSorobanVk(vk));

  // The tree, rebuilt from the published leaves.
  const leaves = v.tree.leaves.map(BigInt);
  for (const c of v.credentials) {
    const commitment = await poseidon([BigInt(c.secreto)]);
    assert.equal(commitment.toString(), c.commitment);
    const leaf = await poseidon([commitment, BigInt(c.equipo), BigInt(c.programa), BigInt(c.vigenteDesde), BigInt(c.vigenteHasta), BigInt(c.hashRecibo), BigInt(c.sal)]);
    assert.equal(leaf, leaves[c.index]);
  }
  const rebuilt = await demoTree(v.credentials.map((c) => ({ ...c, leaf: BigInt(leaves[c.index]) })));
  assert.equal(rebuilt.root.toString(), v.tree.root);

  const required = v.cases.filter((c) => c.context === 'period' && c.root === v.tree.root);
  assert.ok(required.length >= 2, 'two cases on the same tree');
  assert.notEqual(required[0].leaf, required[1].leaf);

  for (const c of v.cases) {
    const w = await witnessOf(paths.strict.wasm, c.inputs);
    assert.deepEqual(w.slice(1, 7).map(String), c.publicSignals, c.name);
    assert.equal(String(w[strictSym.get('main.leaf')]), c.leaf, c.name);
    assert.equal(c.publicSignals[0], c.root);
    assert.equal(c.publicSignals[5], c.nullifier);
    assert.equal(c.publicSignals[4], v.contexts[c.context]);
    assert.equal(await snarkjs.groth16.verify(vk, c.publicSignals, c.proof), true, c.name);
    assert.deepEqual(c.soroban, toSorobanProof(c.proof), c.name);
  }
});
