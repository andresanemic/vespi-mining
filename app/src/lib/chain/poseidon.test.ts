import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD, poseidon } from './poseidon.ts';

const v = JSON.parse(readFileSync(new URL('./vectors/vigencia.json', import.meta.url), 'utf8'));
const B = (x: string) => BigInt(x);

test('Poseidon(1), (2) and (7) give the circuit vector: commitment, leaf and nullifier', () => {
  for (const c of v.credentials) {
    assert.equal(poseidon([B(c.secreto)]), B(c.commitment), `commitment of ${c.name}`);
    const leaf = poseidon([B(c.commitment), B(c.equipo), B(c.programa), B(c.vigenteDesde), B(c.vigenteHasta), B(c.hashRecibo), B(c.sal)]);
    assert.equal(leaf, B(v.tree.leaves[c.index]), `leaf of ${c.name}`);
  }
  for (const k of Object.keys(v.cases)) {
    const c = v.cases[k];
    assert.equal(poseidon([B(c.inputs.secreto), B(c.inputs.contexto)]), B(c.nullifier), `nullifier of case ${c.name}`);
  }
});

test('an input outside the field is refused, not reduced', () => {
  assert.throws(() => poseidon([FIELD]), /field element/);
  assert.throws(() => poseidon([-1n]), /field element/);
});
