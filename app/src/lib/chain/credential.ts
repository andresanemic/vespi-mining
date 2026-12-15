// A credential of the visit, from the request to the tree. When the operator signs her request, her device creates
// the credential's secret and keeps it in the visit; only its commitment goes on. When the jefatura validates that
// request, the issue plan computes the leaf from the commitment, adds the two demo crew credentials on the first
// issue, and gives the new root. The verify link carries what must work outside the tab: the certificate number,
// the issuer and the leaf's index.
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, digestToField, leafOf, newSalt, newSecret } from './tree.ts';
import type { Credential, Equipo, Programa, Visit, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';

/** The mock's fixed date: every validation happens on it, and the receipts and validity dates come from it. */
export const MOCK_DATE = '2026-12-07T15:00:00Z';

/** YYYYMMDD of the validation day and of the same day twelve months later (the month's last day if it has no such day), as estado.ts computes «vence». */
export function datesOf(atISO: string = MOCK_DATE): { desde: number; hasta: number } {
  const d = new Date(atISO);
  if (Number.isNaN(d.getTime())) throw new Error('not a date');
  const ymd = (x: Date) => Number(x.toISOString().slice(0, 10).replace(/-/g, ''));
  const vence = new Date(d);
  const month = vence.getUTCMonth();
  vence.setUTCFullYear(vence.getUTCFullYear() + 1);
  if (vence.getUTCMonth() !== month) vence.setUTCDate(0);
  return { desde: ymd(d), hasta: ymd(vence) };
}

/**
 * Called when the operator signs a request of this visit: creates the credential's secret on this device, once per
 * certification, and returns only its commitment (decimal).
 */
export function requestSecret(store: VisitStore, certificationId: string, random?: (n: number) => Uint8Array): { commitment: string } {
  const v = loadVisit(store);
  const known = v.requests?.[certificationId];
  if (known) return { commitment: known.commitment };
  const { secret, commitment } = newSecret(random);
  const entry = { secret: secret.toString(), commitment: commitment.toString() };
  saveVisit(store, { ...v, requests: { ...(v.requests ?? {}), [certificationId]: entry } });
  return { commitment: entry.commitment };
}

/** Whether a certification was requested in this visit: only those create a credential. */
export const requestedInVisit = (v: Visit, certificationId: string) => !!v.requests?.[certificationId];

/** The first two transport crewmates after the operator, with their authorized CAEX programs. */
const DEMO_CREW: { certificationId: string; programa: Programa }[] = [
  { certificationId: 'demo-crew-1', programa: 0 },
  { certificationId: 'demo-crew-2', programa: 1 },
];

export type IssueInput = { certificationId: string; equipo: Equipo; programa: Programa; desde: number; hasta: number };
export type IssuePlan = {
  /** The validation receipt's digest: issue() anchors it under the issuer. */
  receiptHash: string;
  credential: Credential;
  demoCrew: Credential[];
  leaves: string[];
  root: bigint;
  index: number;
};

/**
 * What issuing `input` publishes, from the visit as it is: the validation receipt signed by `issuer` (the jefatura's
 * wallet), the visit's credential, and on the first issue the two demo crew credentials; the leaves in index order
 * (index 0 is the first credential of the visit, 1 and 2 the demo crew, then each new one) and the root. Issuing a
 * certification again gives the same plan: the same receipt, leaf and index.
 */
export function planIssue(v: Visit, input: IssueInput, issuer: string, at: string = MOCK_DATE, random?: (n: number) => Uint8Array): IssuePlan {
  const existing = v.credentials[input.certificationId];
  if (existing) {
    const leaves = v.leaves.slice();
    return { receiptHash: existing.receiptHash, credential: existing, demoCrew: v.demoCrew, leaves, root: buildTree(leaves.map(BigInt)).root, index: existing.index };
  }
  const request = v.requests?.[input.certificationId];
  if (!request) throw new Error('only a request of this visit creates a credential');
  const receiptOf = (certificationId: string) => buildStepReceipt({ step: 'validate', certificationId, signer: issuer, at }).hash as string;
  const make = (certificationId: string, secret: bigint, commitment: bigint, equipo: Equipo, programa: Programa, index: number): Credential => {
    const salt = newSalt(random);
    const c = { certificationId, secret: secret.toString(), commitment: commitment.toString(), salt: salt.toString(), equipo, programa, desde: input.desde, hasta: input.hasta, receiptHash: receiptOf(certificationId), index };
    return c;
  };

  const first = v.leaves.length === 0;
  const index = first ? 0 : v.leaves.length;
  const credential = make(input.certificationId, BigInt(request.secret), BigInt(request.commitment), input.equipo, input.programa, index);
  let demoCrew = v.demoCrew;
  const leaves = v.leaves.slice();
  leaves[index] = leafOfCredential(credential);
  if (first) {
    demoCrew = DEMO_CREW.map((d, i) => { const s = newSecret(random); return make(d.certificationId, s.secret, s.commitment, 1, d.programa, i + 1); });
    for (const d of demoCrew) leaves[d.index] = leafOfCredential(d);
  }
  return { receiptHash: credential.receiptHash, credential, demoCrew, leaves, root: buildTree(leaves.map(BigInt)).root, index };
}

/** The leaf of a stored credential, as a decimal string (the visit's form). */
export function leafOfCredential(c: Credential): string {
  return leafOf({ commitment: BigInt(c.commitment), equipo: c.equipo, programa: c.programa, desde: c.desde, hasta: c.hasta, receiptHash: c.receiptHash, salt: BigInt(c.salt) }).toString();
}

/** The visit with `plan` in it. */
export function withIssued(v: Visit, plan: IssuePlan): Visit {
  return { ...v, credentials: { ...v.credentials, [plan.credential.certificationId]: plan.credential }, demoCrew: plan.demoCrew, leaves: plan.leaves };
}

/** The leaves after revoking `index`: its leaf becomes 0 and keeps its place. */
export function leavesWithout(v: Visit, index: number): string[] {
  if (!(index >= 0 && index < v.leaves.length)) throw new Error('no leaf at that index');
  return v.leaves.map((l, i) => (i === index ? '0' : l));
}

/**
 * What the operator's device needs to prove with the credential of `certificationId` (or a demo crew member's): the
 * private inputs of the circuit and the root they hold for. Null when the credential has no active leaf.
 */
export function proofInputsOf(v: Visit, certificationId: string): {
  secreto: bigint; equipo: Equipo; programa: Programa; vigenteDesde: number; vigenteHasta: number; hashRecibo: bigint; sal: bigint;
  siblings: bigint[]; pathBits: number[]; root: bigint; index: number;
} | null {
  const c = v.credentials[certificationId] ?? v.demoCrew.find(d => d.certificationId === certificationId);
  if (!c || c.confirmed === 'revoked' || v.leaves[c.index] !== leafOfCredential(c)) return null;
  const tree = buildTree(v.leaves.map(BigInt));
  const { siblings, bits } = tree.pathOf(c.index);
  return {
    secreto: BigInt(c.secret), equipo: c.equipo, programa: c.programa, vigenteDesde: c.desde, vigenteHasta: c.hasta,
    hashRecibo: digestToField(c.receiptHash), sal: BigInt(c.salt), siblings, pathBits: bits, root: tree.root, index: c.index,
  };
}

const CONTRACT = /^C[A-Z2-7]{55}$/;

/** The verify link of a certificate: its number, the issuer and the leaf's index, so it works in another browser. */
export function verifyLink(certNumber: string, issuer: string, index: number): string {
  if (!certNumber) throw new Error('a verify link needs the certificate number');
  if (!CONTRACT.test(issuer)) throw new Error('a verify link needs the issuer wallet');
  if (!Number.isInteger(index) || index < 0) throw new Error('a verify link needs the leaf index');
  return `?verificar=${encodeURIComponent(certNumber)}&emisor=${issuer}&posicion=${index}`;
}

/** Reads a verify link (its query string): the certificate number, and the issuer and index when both are well formed. */
export function parseVerifyLink(search: string): { certNumber: string; issuer?: string; index?: number } | null {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const certNumber = q.get('verificar');
  if (!certNumber) return null;
  const issuer = q.get('emisor') ?? '';
  const pos = q.get('posicion') ?? '';
  if (CONTRACT.test(issuer) && /^\d+$/.test(pos) && Number(pos) < 1024) return { certNumber, issuer, index: Number(pos) };
  return { certNumber };
}

