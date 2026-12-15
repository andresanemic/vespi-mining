import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { fromKernelProof, fromKernelVk, sorobanHex, toKernel, toSoroban, toSorobanVk } from './formats.ts';

const v = JSON.parse(readFileSync(new URL('./vectors/vigencia.json', import.meta.url), 'utf8'));
const vkText = readFileSync(new URL('./vectors/verification_key.json', import.meta.url), 'utf8');
const vk = JSON.parse(vkText);
const deployment = JSON.parse(readFileSync(new URL('./deployment.json', import.meta.url), 'utf8'));

test('the verification key in the app is the one the contract was deployed with', () => {
  assert.equal(createHash('sha256').update(vkText.replace(/\r\n/g, '\n')).digest('hex'), deployment.vkSha256);
  assert.equal(vk.nPublic, 6);
});

test('toSoroban matches the bytes the contract test accepts', () => {
  for (const k of Object.keys(v.cases)) {
    const c = v.cases[k];
    assert.deepEqual(sorobanHex(toSoroban(c.proof)), c.soroban, `proof of case ${c.name}`);
    const bytes = toSoroban(c.proof);
    assert.deepEqual([bytes.a.length, bytes.b.length, bytes.c.length], [64, 128, 64]);
  }
  assert.deepEqual(toSorobanVk(vk), v.soroban.vk);
});

test('the kernel form keeps every coordinate, and goes back to snarkjs unchanged', () => {
  const c = v.cases[0];
  const k = toKernel(c.proof, vk);
  assert.equal(k.verificationKey.schema, 'vespi-groth16-bn254-v1');
  assert.equal(k.verificationKey.nPublic, 6);
  assert.equal(k.verificationKey.ic.length, 7);
  assert.deepEqual(k.proof.a, c.proof.pi_a.slice(0, 2));
  assert.deepEqual(k.proof.b, c.proof.pi_b.slice(0, 2));
  const back = fromKernelProof(k.proof);
  assert.deepEqual([back.pi_a, back.pi_b, back.pi_c], [c.proof.pi_a, c.proof.pi_b, c.proof.pi_c]);
  const vkBack = fromKernelVk(k.verificationKey);
  for (const key of ['vk_alpha_1', 'vk_beta_2', 'vk_gamma_2', 'vk_delta_2', 'IC', 'nPublic', 'curve', 'protocol']) assert.deepEqual(vkBack[key], vk[key], key);
});

test('a point that is not affine, or a coordinate outside the field, is refused', () => {
  const c = v.cases[0];
  assert.throws(() => toSoroban({ ...c.proof, pi_a: [c.proof.pi_a[0], c.proof.pi_a[1], '2'] }), /affine/);
  assert.throws(() => toSoroban({ ...c.proof, pi_c: ['21888242871839275222246405745257275088696311157297823662689037894645226208583', '1', '1'] }), /field/);
});
