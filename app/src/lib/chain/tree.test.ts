import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, digestToField, fieldToHex, leafOf, newSecret } from './tree.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD, poseidon } from './poseidon.ts';

const v = JSON.parse(readFileSync(new URL('./vectors/vigencia.json', import.meta.url), 'utf8'));
const B = (x: string) => BigInt(x);
const credential = (c: Record<string, string>) => ({
  commitment: B(c.commitment), equipo: Number(c.equipo) as 1, programa: Number(c.programa) as 0, desde: Number(c.vigenteDesde), hasta: Number(c.vigenteHasta),
  receiptHash: fieldToHex(B(c.hashRecibo)), salt: B(c.sal),
});

test('leafOf and root match the circuit vector', () => {
  const leaves = v.credentials.map((c: Record<string, string>) => leafOf(credential(c)));
  assert.deepEqual(leaves, v.tree.leaves.map(B));
  const tree = buildTree(leaves);
  assert.equal(tree.root, B(v.tree.root));
  assert.equal(fieldToHex(tree.root), v.tree.rootHex);
  // The path the circuit was given for each case is the one the tree gives.
  let compared = 0;
  for (const k of Object.keys(v.cases)) {
    const c = v.cases[k];
    const p = tree.pathOf(c.credentialIndex);
    if (c.inputs.root !== v.tree.root) continue; // cases on another root are tampering cases
    compared++;
    assert.deepEqual(p.siblings.map(String), c.inputs.siblings, `siblings of case ${c.name}`);
    assert.deepEqual(p.bits.map(String), c.inputs.pathBits, `bits of case ${c.name}`);
  }
  assert.ok(compared >= 1, 'at least one vector case gives its path');
});

test('revoking replaces the leaf with zero and no other index moves', () => {
  const leaves = v.tree.leaves.map(B);
  const before = buildTree(leaves);
  const revoked = leaves.slice();
  revoked[0] = 0n;
  const after = buildTree(revoked);
  assert.equal(after.root, B(v.tree.rootAfterRevoking0));
  assert.notEqual(after.root, before.root);
  // Leaf 1 stays at index 1, next to the zero; leaf 2's path changes only where it passes over that pair.
  assert.equal(after.pathOf(0).siblings[0], leaves[1]);
  assert.equal(after.pathOf(2).siblings[0], before.pathOf(2).siblings[0]);
  assert.notEqual(after.pathOf(2).siblings[1], before.pathOf(2).siblings[1]);
  assert.deepEqual(after.pathOf(2).siblings.slice(2), before.pathOf(2).siblings.slice(2));
  assert.equal(after.pathOf(1).siblings[0], 0n);
});

test('a receipt digest enters the leaf with its top byte zeroed', () => {
  assert.equal(digestToField('ff' + '11'.repeat(31)), B('0x00' + '11'.repeat(31)));
  assert.throws(() => digestToField('zz'), /64 hex/);
});

test('newSecret gives a field element and its Poseidon commitment; two calls differ', () => {
  const a = newSecret();
  const b = newSecret();
  assert.ok(a.secret > 0n && a.secret < FIELD);
  assert.equal(a.commitment, poseidon([a.secret]));
  assert.notEqual(a.secret, b.secret);
});

test('a leaf refuses values the circuit would not accept', () => {
  const c = credential(v.credentials[0]);
  assert.throws(() => leafOf({ ...c, equipo: 5 as 1 }), /equipo/);
  assert.throws(() => leafOf({ ...c, programa: 4 as 0 }), /programa/);
  assert.throws(() => leafOf({ ...c, desde: 20271207, hasta: 20261207 }), /desde/);
  assert.throws(() => buildTree(new Array(1025).fill(0n)), /at most/);
});
