// The credential tree of an issuer, as the circuit reads it: a Poseidon Merkle tree of depth 10 whose leaves are
// Poseidon(commitment, equipo, programa, desde, hasta, receiptHash as a field, salt). An empty or revoked leaf is 0
// and keeps its index. The jefatura computes leaves and root from commitments, never from secrets.
// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD, poseidon } from './poseidon.ts';
import type { Equipo, Programa } from './visit';

export const DEPTH = 10;
export const CAPACITY = 2 ** DEPTH;

/** A 32-byte digest (64 hex characters) as a field element: big-endian, with its most significant byte set to zero. */
export function digestToField(hex: string): bigint {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('a digest is 64 hex characters');
  return BigInt('0x00' + hex.slice(2));
}

/** A field element as 64 hex characters, big-endian (the form crew_gate takes as BytesN<32>). */
export function fieldToHex(v: bigint): string {
  if (v < 0n || v >= FIELD) throw new Error('not a field element');
  return v.toString(16).padStart(64, '0');
}

/** Reads a root from the registry's 32-byte hex form or from its decimal field representation. */
export function parseRoot(root: bigint | string): bigint {
  const encoded = typeof root === 'string' && /^[0-9a-f]{64}$/i.test(root) ? '0x' + root : root;
  if (typeof encoded !== 'bigint' && !/^(0|[1-9][0-9]*|0x[0-9a-f]+)$/i.test(encoded)) throw new Error('not a field element');
  const value = BigInt(encoded);
  if (value < 0n || value >= FIELD) throw new Error('not a field element');
  return value;
}

/** A new credential secret, created on the operator's device, and its commitment Poseidon(secret). */
export function newSecret(random: (n: number) => Uint8Array = n => globalThis.crypto.getRandomValues(new Uint8Array(n))): { secret: bigint; commitment: bigint } {
  const bytes = random(32);
  bytes[0] = 0; // below 2^248, so below the field order
  const secret = BigInt('0x' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''));
  if (secret === 0n) throw new Error('the random source returned zero');
  return { secret, commitment: poseidon([secret]) };
}

/** A random salt for a leaf, below the field order. */
export const newSalt = (random?: (n: number) => Uint8Array) => newSecret(random).secret;

const YYYYMMDD = /^\d{8}$/;
/** The leaf of a credential. `receiptHash` is the validation receipt's digest (64 hex). */
export function leafOf(c: { commitment: bigint; equipo: Equipo; programa: Programa; desde: number; hasta: number; receiptHash: string; salt: bigint }): bigint {
  if (![1, 2, 3, 4].includes(c.equipo)) throw new Error('equipo is 1 to 4');
  if (![0, 1, 2, 3].includes(c.programa)) throw new Error('programa is 0 to 3');
  if (!YYYYMMDD.test(String(c.desde)) || !YYYYMMDD.test(String(c.hasta)) || c.desde > c.hasta) throw new Error('desde and hasta are YYYYMMDD dates, desde first');
  return poseidon([c.commitment, BigInt(c.equipo), BigInt(c.programa), BigInt(c.desde), BigInt(c.hasta), digestToField(c.receiptHash), c.salt]);
}

// zeros[i]: the root of an empty subtree of height i.
const zeros: bigint[] = [0n];
for (let i = 0; i < DEPTH; i++) zeros.push(poseidon([zeros[i], zeros[i]]));

/**
 * The tree of `leaves` in order (index i is leaves[i]; a revoked leaf is 0n and keeps its index), its root, and the
 * Merkle path of any index: siblings from the leaf up, and bits[i] = bit i of the index (1: the node is a right child).
 */
export function buildTree(leaves: bigint[]): { root: bigint; pathOf(index: number): { siblings: bigint[]; bits: number[] } } {
  if (leaves.length > CAPACITY) throw new Error(`a tree holds at most ${CAPACITY} leaves`);
  for (const l of leaves) if (typeof l !== 'bigint' || l < 0n || l >= FIELD) throw new Error('a leaf is a field element');
  const levels: bigint[][] = [leaves.slice()];
  for (let i = 0; i < DEPTH; i++) {
    const below = levels[i];
    const above: bigint[] = [];
    for (let j = 0; j < below.length; j += 2) above.push(poseidon([below[j], j + 1 < below.length ? below[j + 1] : zeros[i]]));
    levels.push(above);
  }
  const root = levels[DEPTH][0] ?? zeros[DEPTH];
  return {
    root,
    pathOf(index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= Math.max(leaves.length, 1) || index >= CAPACITY) throw new Error('no leaf at that index');
      const siblings: bigint[] = [];
      const bits: number[] = [];
      for (let i = 0, k = index; i < DEPTH; i++, k >>= 1) {
        siblings.push(levels[i][k ^ 1] ?? zeros[i]);
        bits.push(k & 1);
      }
      return { siblings, bits };
    },
  };
}
