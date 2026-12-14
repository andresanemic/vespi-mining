// A second proof set for the contract tests (contracts/crew_gate/testdata/second-set.json): another
// crew_gate address, gate, dates, tree and random secrets, with periods on four fixed escrows.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as snarkjs from 'snarkjs';
import {
  R, ROOT, buildTree, contractStrKey, digestToField, fieldToHex32, gateContext, paths, periodContext, periodIdOf, poseidon, stringify,
  terminateCurves,
} from './lib.mjs';
import { inputsFor } from './fixture.mjs';
import { toSorobanProof } from './formats.mjs';

const OUT = process.argv[2] ?? path.join(ROOT, '..', 'contracts', 'crew_gate', 'testdata', 'second-set.json');
const vk = JSON.parse(readFileSync(paths.keys.vk, 'utf8'));
const rnd = () => digestToField(randomBytes(32));
const addr = (label) => contractStrKey(createHash('sha256').update(label).digest());
const CREW = addr('second set crew_gate ' + randomBytes(8).toString('hex'));
// Periods p1 to p4 sit on milestone 1 of four fixed escrows.
const ESCROWS = { p1: addr('second set escrow 1'), p2: addr('second set escrow 2'), p3: addr('second set escrow 3'), p4: addr('second set escrow 4') };
const HITO = 1;
const FECHA = 20270110, GATE = 'porteria-7';
const SPECS = [
  { equipo: 3, programa: 2, desde: 20260301, hasta: 20270301 },
  { equipo: 3, programa: 0, desde: 20270110, hasta: 20280110 },
  { equipo: 3, programa: 2, desde: 20260111, hasta: 20270110 },
  { equipo: 3, programa: 1, desde: 20260301, hasta: 20270301 },
  { equipo: 2, programa: 2, desde: 20260301, hasta: 20270301 },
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
const tree2 = await buildTree(creds.map((c, i) => (i === 1 ? 0n : c.leaf)));

async function mk(name, cred, t, contexto, mascara, fecha = FECHA) {
  const inputs = stringify(await inputsFor(cred, t, contexto, { mascara: BigInt(mascara), fechaControl: BigInt(fecha) }));
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(inputs, paths.served.wasm, paths.served.zkey);
  if (!(await snarkjs.groth16.verify(vk, publicSignals, proof))) throw new Error(name + ' does not verify');
  for (const s of publicSignals) if (BigInt(s) >= R) throw new Error('not canonical');
  return { name, publicSignals, nullifierHex: fieldToHex32(BigInt(publicSignals[5])), soroban: toSorobanProof(proof) };
}
const ids = Object.fromEntries(Object.entries(ESCROWS).map(([k, e]) => [k, periodIdOf(e, HITO)]));
const p2 = periodContext(CREW, ids.p2), p3 = periodContext(CREW, ids.p3), p4 = periodContext(CREW, ids.p4);
const g = gateContext(CREW, GATE, FECHA);
const cases = [
  await mk('a', creds[0], tree, p3, 5),
  await mk('b', creds[1], tree, p3, 5),
  await mk('c_last_day', creds[2], tree, p3, 5),
  await mk('a_gate', creds[0], tree, g, 5),
  await mk('a_period2', creds[0], tree, p2, 5),
  await mk('c_after_revoking_1', creds[2], tree2, p3, 5),
  await mk('a_after_revoking_1', creds[0], tree2, p3, 5),
  // equipo 3, programa 0, proven with mask 1: public inputs (.., 3, 1, ..). Period p4 is opened with equipo 1, mask 3.
  await mk('swapped', creds[5], tree, p4, 1),
  // program 1 is outside mask 5 but inside mask 15: valid only for another mask.
  await mk('d_mask15', creds[3], tree, p3, 15),
  // equipo 2 credential.
  await mk('e_equipo2', creds[4], tree, p3, 5),
];
// The honest generator must refuse what the period does not accept.
let refused = 0;
for (const [c, m, f] of [[creds[3], 5, FECHA], [creds[2], 5, FECHA + 1], [creds[1], 5, FECHA - 1]]) {
  try { await mk('x', c, tree, p3, m, f); } catch { refused++; }
}
const out = {
  description: 'Second proof set for the crew_gate tests. Random test values, not demo secrets.',
  crewGate: CREW, escrows: ESCROWS, hito: String(HITO), gate: GATE, fechaControl: String(FECHA), equipo: '3', mascara: '5',
  refusedByProver: String(refused),
  periodIdsHex: Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.toString('hex')])),
  contextsHex: { period3: fieldToHex32(p3), period2: fieldToHex32(p2), period4: fieldToHex32(p4), gate: fieldToHex32(g) },
  rootHex: fieldToHex32(tree.root), rootAfterRevoking1Hex: fieldToHex32(tree2.root), cases,
};
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log('wrote', OUT, 'refusedByProver', refused);
await terminateCurves();
