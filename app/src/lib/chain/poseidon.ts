// Poseidon over the BN254 scalar field, as circomlib 2.0.5 computes it (poseidon.circom, PoseidonEx with one output
// and initial state 0): the same hash the validity circuit uses, so the jefatura's leaf and the tree's root in the
// browser are the circuit's. A port of the template's arithmetic, step by step; the constants are generated.
// @ts-expect-error Node runs these TypeScript files directly.
import { POSEIDON } from './poseidon-constants.ts';

/** The BN254 scalar field order: every circuit value is below it. */
export const FIELD = 0x30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001n;

const N_ROUNDS_F = 8;
const N_ROUNDS_P = [56, 57, 56, 60, 60, 63, 64, 63, 60, 66, 60, 65, 70, 60, 64, 68];

type Params = { t: number; C: bigint[]; S: bigint[]; M: bigint[][]; P: bigint[][] };
const cache = new Map<number, Params>();
function params(t: number): Params {
  let p = cache.get(t);
  if (!p) {
    const k = POSEIDON[t];
    if (!k) throw new Error(`Poseidon with ${t - 1} inputs is not supported here`);
    const big = (a: string[]) => a.map(h => BigInt('0x' + h));
    const matrix = (a: string[]) => Array.from({ length: t }, (_, j) => big(a.slice(j * t, (j + 1) * t)));
    p = { t, C: big(k.C), S: big(k.S), M: matrix(k.M), P: matrix(k.P) };
    cache.set(t, p);
  }
  return p;
}

const mod = (x: bigint) => ((x % FIELD) + FIELD) % FIELD;
const sigma = (x: bigint) => { const x2 = (x * x) % FIELD; const x4 = (x2 * x2) % FIELD; return (x4 * x) % FIELD; };
const ark = (s: bigint[], C: bigint[], r: number) => s.map((v, i) => (v + C[i + r]) % FIELD);
// Mix: out[i] = Σ_j M[j][i] · in[j]
const mix = (s: bigint[], M: bigint[][]) => s.map((_, i) => mod(s.reduce((acc, v, j) => acc + M[j][i] * v, 0n)));

/** Poseidon(inputs) as circomlib's Poseidon(n) template: 1, 2 and 7 inputs. Each input must be a field element. */
export function poseidon(inputs: bigint[]): bigint {
  for (const v of inputs) if (typeof v !== 'bigint' || v < 0n || v >= FIELD) throw new Error('a Poseidon input must be a field element');
  const t = inputs.length + 1;
  const { C, S, M, P } = params(t);
  const nRP = N_ROUNDS_P[t - 2];
  const half = N_ROUNDS_F / 2;

  let s = ark([0n, ...inputs], C, 0);
  for (let r = 0; r < half - 1; r++) s = mix(ark(s.map(sigma), C, (r + 1) * t), M);
  s = mix(ark(s.map(sigma), C, half * t), P);
  for (let r = 0; r < nRP; r++) {
    const inp = [(sigma(s[0]) + C[(half + 1) * t + r]) % FIELD, ...s.slice(1)];
    const base = (t * 2 - 1) * r;
    const out0 = mod(inp.reduce((acc, v, i) => acc + S[base + i] * v, 0n));
    s = [out0, ...inp.slice(1).map((v, k) => mod(v + inp[0] * S[base + t + k]))];
  }
  for (let r = 0; r < half - 1; r++) s = mix(ark(s.map(sigma), C, (half + 1) * t + nRP + r * t), M);
  s = s.map(sigma);
  return mod(s.reduce((acc, v, j) => acc + M[j][0] * v, 0n));
}
