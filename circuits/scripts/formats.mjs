// snarkjs (Circom) -> the byte layout of the Soroban BN254 verifier (soroban-examples groth16_verifier).
//   G1 = x || y, 32 bytes big-endian each.
//   G2 = x.c1 || x.c0 || y.c1 || y.c0: imaginary part first. snarkjs gives [c0, c1], so each pair flips.
//   Public inputs stay as decimal field elements.
// This layout was accepted by the example contract on testnet on day 0; the contract tests confirm it again.
import { P, R } from './lib.mjs';

const fq = (s) => {
  const v = BigInt(s);
  if (v >= P) throw new Error('coordinate outside Fq');
  return v.toString(16).padStart(64, '0');
};
const g1 = (p) => {
  if (p[2] !== '1') throw new Error('G1 point is not affine');
  return fq(p[0]) + fq(p[1]);
};
const g2 = (p) => {
  if (p[2][0] !== '1' || p[2][1] !== '0') throw new Error('G2 point is not affine');
  return fq(p[0][1]) + fq(p[0][0]) + fq(p[1][1]) + fq(p[1][0]);
};

export function toSorobanVk(vk) {
  return { alpha: g1(vk.vk_alpha_1), beta: g2(vk.vk_beta_2), gamma: g2(vk.vk_gamma_2), delta: g2(vk.vk_delta_2), ic: vk.IC.map(g1) };
}

export function toSorobanProof(proof) {
  return { a: g1(proof.pi_a), b: g2(proof.pi_b), c: g1(proof.pi_c) };
}

export function assertCanonical(publicSignals) {
  for (const s of publicSignals) if (BigInt(s) >= R) throw new Error('public signal is not canonical');
}
