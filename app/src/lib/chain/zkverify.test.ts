import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { BACKEND_DIGEST, CIRCUIT_DIGEST, KERNEL_VK_DIGEST, VK, verifyPresentation } from './zkverify.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { toKernelVk } from './formats.ts';
import kernelZk from '../kernel/zk.js';

const v = JSON.parse(readFileSync(new URL('./vectors/vigencia.json', import.meta.url), 'utf8'));
after(async () => { await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(); });

// Case 0 of the circuit vector: the operator proves for the payment period, with a real Groth16 proof.
const c = v.cases[0];
const period = { root: v.tree.root, equipo: 1, mascara: 15, fechaControl: 20261207, contexto: v.contexts.period };
const presentation = { proof: c.proof, publicSignals: c.publicSignals, nullifier: c.nullifier };

test('the pins: the key digest is the kernel\'s for the deployed key, the circuit digest is the served generator\'s', () => {
  assert.equal((kernelZk as { digestZkVerificationKey(k: unknown): string }).digestZkVerificationKey(toKernelVk(VK)), KERNEL_VK_DIGEST);
  const wasm = readFileSync(new URL('../../../public/zk/vigencia.wasm', import.meta.url));
  assert.equal(createHash('sha256').update(wasm).digest('hex'), CIRCUIT_DIGEST);
  assert.equal(createHash('sha256').update('snarkjs 0.8.0 groth16.verify bn128').digest('hex'), BACKEND_DIGEST);
});

test('a valid proof is verified, with the kernel evidence', async () => {
  const r = await verifyPresentation({ ...presentation, expected: period });
  assert.equal(r.status, 'verified');
  assert.equal(r.evidence?.vkDigest, KERNEL_VK_DIGEST);
  assert.deepEqual(r.evidence?.publicInputs, c.publicSignals);
});

test('a public input altered: the period expects another equipment, and the presentation cannot change it', async () => {
  assert.equal((await verifyPresentation({ ...presentation, expected: { ...period, equipo: 2 } })).status, 'public_inputs_mismatch');
  // The presentation brings signals for equipment 2: the expected value is the period's, not the presentation's.
  const forged = { ...presentation, publicSignals: c.publicSignals.map((s: string, i: number) => (i === 1 ? '2' : s)) };
  assert.equal((await verifyPresentation({ ...forged, expected: period })).status, 'public_inputs_mismatch');
  // Another root (the registry was updated): the same proof no longer passes.
  assert.equal((await verifyPresentation({ ...presentation, expected: { ...period, root: v.tree.rootAfterRevoking0 } })).status, 'public_inputs_mismatch');
  // A nullifier that is not the one the proof carries.
  assert.equal((await verifyPresentation({ ...presentation, nullifier: v.cases[1].nullifier, expected: period })).status, 'public_inputs_mismatch');
});

test('a proof altered is invalid_proof', async () => {
  const other = v.cases[1].proof;
  const altered = { ...c.proof, pi_a: other.pi_a };
  assert.equal((await verifyPresentation({ ...presentation, proof: altered, expected: period })).status, 'invalid_proof');
});

test('a key with another digest is a configuration error', async () => {
  const otherKey = { ...VK, IC: [VK.IC[1], VK.IC[0], ...VK.IC.slice(2)] };
  assert.equal((await verifyPresentation({ ...presentation, expected: period }, { vk: otherKey })).status, 'config');
});

test('a nullifier outside the field is refused before any verification', async () => {
  let called = 0;
  const verify = async () => { called++; return true; };
  const field = '21888242871839275222246405745257275088548364400416034343698204186575808495617';
  assert.equal((await verifyPresentation({ ...presentation, nullifier: field, expected: period }, { verify })).status, 'malformed');
  assert.equal((await verifyPresentation({ ...presentation, nullifier: '-1', expected: period }, { verify })).status, 'malformed');
  assert.equal(called, 0);
});
