// A third proof set for the contract tests (contracts/crew_gate/testdata/third-set.json): period ids
// derived from three fixed escrows and two milestones, computed here outside the Soroban host, and
// proofs for another crew_gate address and a random tree.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as snarkjs from 'snarkjs';
import { R, ROOT, buildTree, contractStrKey, digestToField, fieldToHex32, paths, periodContext, periodIdOf, poseidon, stringify, terminateCurves } from './lib.mjs';
import { TEST_CREW_GATE, TEST_ESCROW, inputsFor } from './fixture.mjs';
import { toSorobanProof } from './formats.mjs';

const OUT = process.argv[2] ?? path.join(ROOT, '..', 'contracts', 'crew_gate', 'testdata', 'third-set.json');
const vk = JSON.parse(readFileSync(paths.keys.vk, 'utf8'));
const rnd = () => digestToField(randomBytes(32));
const CREW = contractStrKey(createHash('sha256').update('third set crew_gate ' + randomBytes(8).toString('hex')).digest());
const A = TEST_ESCROW;
const B = 'CDUBTZ3FVTGO455LYE2EWUZGSWGZZ7E53BMFYNOCX3DIPVLGA2KXMFTS';
const C = 'CAYCLZKFH5XK5IPZK7CAWHRPKX2MSKXVRRPEYZTQFVHATBAGRG3IUPZ7';
const FECHA = 20270110;
const SPECS = [
  { equipo: 3, programa: 2, desde: 20260301, hasta: 20270301 },
  { equipo: 3, programa: 0, desde: 20270110, hasta: 20280110 },
  { equipo: 3, programa: 0, desde: 20260301, hasta: 20270301 },
];
const creds = [];
for (let i = 0; i < SPECS.length; i++) {
  const s = SPECS[i];
  const secret = rnd(), receiptHash = rnd(), salt = rnd();
  const commitment = await poseidon([secret]);
  const leaf = await poseidon([commitment, BigInt(s.equipo), BigInt(s.programa), BigInt(s.desde), BigInt(s.hasta), receiptHash, salt]);
  creds.push({ index: i, ...s, secret, commitment, receiptHash, salt, leaf });
}
const tree = await buildTree(creds.map((c) => c.leaf));
async function mk(name, cred, contexto, mascara) {
  const inputs = stringify(await inputsFor(cred, tree, contexto, { mascara: BigInt(mascara), fechaControl: BigInt(FECHA) }));
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(inputs, paths.served.wasm, paths.served.zkey);
  if (!(await snarkjs.groth16.verify(vk, publicSignals, proof))) throw new Error(name + ' does not verify');
  for (const s of publicSignals) if (BigInt(s) >= R) throw new Error('not canonical');
  return { name, publicSignals, nullifierHex: fieldToHex32(BigInt(publicSignals[5])), soroban: toSorobanProof(proof) };
}
const ids = {
  a0: periodIdOf(A, 0), a1: periodIdOf(A, 1), b0: periodIdOf(B, 0), b1: periodIdOf(B, 1), c0: periodIdOf(C, 0), c1: periodIdOf(C, 1),
};
const ctx = { c1: periodContext(CREW, ids.c1), b0: periodContext(CREW, ids.b0), b1: periodContext(CREW, ids.b1) };
const cases = [
  await mk('x_c1', creds[0], ctx.c1, 5),
  await mk('y_c1', creds[1], ctx.c1, 5),
  await mk('x_b0', creds[0], ctx.b0, 5),
  // equipo 3, programa 0, mask 1: public inputs (.., 3, 1, ..). Period b1 is opened with equipo 1, mask 3.
  await mk('swapped_b1', creds[2], ctx.b1, 1),
];
const out = {
  description: 'Third proof set for the crew_gate tests. Random test values, not demo secrets.',
  crewGate: CREW, escrowA: A, escrowB: B, escrowC: C, fechaControl: String(FECHA),
  periodIdsHex: Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.toString('hex')])),
  contextsHex: Object.fromEntries(Object.entries(ctx).map(([k, v]) => [k, fieldToHex32(v)])),
  // Contexts of the same ids under the vectors' crew_gate address.
  vectorContextsHex: Object.fromEntries(['a0', 'b0', 'c1'].map((k) => [k, fieldToHex32(periodContext(TEST_CREW_GATE, ids[k]))])),
  rootHex: fieldToHex32(tree.root), cases,
};
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log('wrote', OUT);
await terminateCurves();
