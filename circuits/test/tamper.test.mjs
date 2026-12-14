// Tamper tests. For each broken condition a dishonest prover computes every signal
// consistently (the lax build has no final checks) and the strict R1CS must still reject it.
// A passing witness here means the circuit is missing that constraint.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkWitness, paths, poseidon, readSym, strictFromLax, witnessOf } from '../scripts/lib.mjs';
import { terminateCurves } from '../scripts/lib.mjs';
import { FECHA_CONTROL, MASCARA, contexts, credentialOf, demoCredentials, demoTree, inputsFor } from '../scripts/fixture.mjs';

let creds, tree, ctx, valid, laxSym, strictSym;

before(async () => {
  creds = await demoCredentials();
  tree = await demoTree(creds);
  ctx = contexts().period;
  valid = await inputsFor(creds[0], tree, ctx);
  laxSym = readSym(paths.lax.sym);
  strictSym = readSym(paths.strict.sym);
});

async function dishonestWitnessPasses(inputs) {
  const lax = await witnessOf(paths.lax.wasm, inputs);
  return checkWitness(paths.strict.r1cs, strictFromLax(lax, laxSym, strictSym));
}

// An honest witness with one input overwritten by hand, for the range checks.
async function editedWitnessPasses(name, value) {
  const w = await witnessOf(paths.strict.wasm, valid);
  const wire = strictSym.get(`main.${name}`);
  assert.ok(wire > 0, `main.${name} has a wire`);
  w[wire] = value;
  return checkWitness(paths.strict.r1cs, w);
}

after(terminateCurves);

test('control: the honest witness, rebuilt through the lax build, satisfies the strict constraints', async () => {
  assert.equal(await dishonestWitnessPasses(valid), true);
});

test('a leaf that is not in the tree is rejected', async () => {
  const outsider = await credentialOf(3, { name: 'outsider', equipo: 1, programa: 1, desde: 20261207, hasta: 20271207 });
  const inputs = await inputsFor(outsider, tree, ctx);
  assert.equal(await dishonestWitnessPasses(inputs), false);
});

test('another equipment is rejected', async () => {
  assert.equal(await dishonestWitnessPasses({ ...valid, equipo: 2n }), false);
});

test('a program outside the mask is rejected', async () => {
  const mask = BigInt(MASCARA & ~(1 << creds[0].programa));
  assert.equal(await dishonestWitnessPasses({ ...valid, mascara: mask }), false);
});

test('an expired credential is rejected (control date after vigenteHasta)', async () => {
  assert.equal(await dishonestWitnessPasses({ ...valid, fechaControl: BigInt(creds[0].hasta + 1) }), false);
});

test('a control date before vigenteDesde is rejected', async () => {
  assert.equal(await dishonestWitnessPasses({ ...valid, fechaControl: BigInt(creds[0].desde - 1) }), false);
});

test("someone else's secret is rejected", async () => {
  const foreign = creds[1].secret;
  const nullifier = await poseidon([foreign, ctx]);
  assert.equal(await dishonestWitnessPasses({ ...valid, secreto: foreign, nullifier }), false);
});

test('a nullifier that does not come from the secret and the context is rejected', async () => {
  assert.equal(await dishonestWitnessPasses({ ...valid, nullifier: valid.nullifier + 1n }), false);
});

test('programa = 4 is rejected', async () => {
  assert.equal(await editedWitnessPasses('programa', 4n), false);
  await assert.rejects(witnessOf(paths.strict.wasm, { ...valid, programa: 4n }));
});

test('mascara = 16 is rejected', async () => {
  assert.equal(await editedWitnessPasses('mascara', 16n), false);
  await assert.rejects(witnessOf(paths.strict.wasm, { ...valid, mascara: 16n }));
});

test('a date above 2^32 is rejected', async () => {
  const big = BigInt(FECHA_CONTROL) + (1n << 32n);
  assert.equal(await editedWitnessPasses('fechaControl', big), false);
  await assert.rejects(witnessOf(paths.strict.wasm, { ...valid, fechaControl: big }));
});
