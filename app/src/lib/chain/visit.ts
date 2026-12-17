// The visit: everything one browser tab holds for its tour on the chain. It lives in the tab's
// sessionStorage, so a reload keeps it and a new tab or "Restart the tour" starts a new one. The
// store is passed in, so the same code runs in the browser and in Node tests.
//
// It holds key material (the fee account and the companies' accounts, the credential secrets): it
// is never sent anywhere by this module, and a stored value that does not have the exact shape below
// is removed instead of being read.

export const VISIT_KEY = 'vespi-mining-visit-1';

export type Role = 'operador' | 'instructor' | 'jefatura';
export type Keypair = { publicKey: string; secret: string };
export type Equipo = 1 | 2 | 3 | 4;
export type Programa = 0 | 1 | 2 | 3;

export type Credential = {
  certificationId: string; secret: string; commitment: string; salt: string; equipo: Equipo; programa: Programa;
  desde: number; hasta: number; receiptHash: string; index: number;
  /** What this visit saw confirmed on the chain: a stale read never undoes it. */
  confirmed?: 'issued' | 'revoked';
};
/** startedAt: when the call began; sentAt: when the network accepted its transaction (it can land until about 30 s later). */
export type PendingTx = { kind: 'anchor' | 'issue' | 'revoke' | 'submit' | 'approve' | 'release'; hash?: string; receiptHash?: string; startedAt: number; sentAt?: number };
export type MonthStep = 'accounts' | 'deploy' | 'approver' | 'period' | 'fund' | 'demo-proofs' | 'done';
export type Month = {
  step: MonthStep; escrow?: string; periodId?: string; cupos: number; equipo: Equipo; mascara: number;
  handed: string[]; counted: number; approved: boolean; released: boolean;
  countedBy?: string[];
  issuer?: string;
  operatorId?: string;
  releaseTx?: string;
  escrowAuthorization?: string;
  paymentTx?: { operation: string; hash: string; xdr: string; expiresAt: number; escrow?: string; relayAuthorization?: string; escrowAuthorization?: string };
};
export type Visit = {
  feeAccount?: Keypair;
  wallets: Partial<Record<Role, { contractId: string; credentialId: string }>>;
  accounts?: Record<'principal' | 'contractor' | 'escrowAdmin', Keypair>;
  /** The secret the operator's device creates when she signs a request, by certificationId; only its commitment leaves the device. */
  requests?: Record<string, { secret: string; commitment: string }>;
  credentials: Record<string, Credential>; // by certificationId
  demoCrew: Credential[];
  leaves: string[]; // tree leaves in order; a revoked leaf is "0"
  month?: Month;
  pending: PendingTx[];
  /** Proofs the operator handed to her contractor, by period id: the proof (snarkjs JSON), its signals and nullifier. */
  presentations?: Record<string, Handed>;
};
export type Handed = { certificationId: string; proof: string; publicSignals: string[]; nullifier: string; presentedRoot: string; at: number; evidence?: Record<string, unknown> };

/** The subset of the Web Storage API the visit needs (sessionStorage in the browser). */
export type VisitStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const emptyVisit = (): Visit => ({ wallets: {}, credentials: {}, demoCrew: [], leaves: [], pending: [] });

// ── Shape checks: each returns a clean copy or throws ─────────────────────────────────────────────
class Shape extends Error {}
const fail = (): never => { throw new Shape(); };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown) => (isObject(v) ? v : fail());
const str = (v: unknown) => (typeof v === 'string' ? v : fail());
const optStr = (v: unknown) => (v === undefined ? undefined : str(v));
const int = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) => (Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : fail());
const bool = (v: unknown) => (typeof v === 'boolean' ? v : fail());
const oneOf = <T extends string>(v: unknown, set: readonly T[]) => (set.includes(v as T) ? (v as T) : fail());
const arr = (v: unknown) => (Array.isArray(v) ? v : fail());
const withoutUndefined = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const ROLES = ['operador', 'instructor', 'jefatura'] as const;
const ACCOUNTS = ['principal', 'contractor', 'escrowAdmin'] as const;
const PENDING = ['anchor', 'issue', 'revoke', 'submit', 'approve', 'release'] as const;
const STEPS = ['accounts', 'deploy', 'approver', 'period', 'fund', 'demo-proofs', 'done'] as const;

const keypair = (v: unknown): Keypair => { const o = obj(v); return { publicKey: str(o.publicKey), secret: str(o.secret) }; };
const credential = (v: unknown): Credential => {
  const o = obj(v);
  return {
    certificationId: str(o.certificationId), secret: str(o.secret), commitment: str(o.commitment), salt: str(o.salt),
    equipo: int(o.equipo, 1, 4) as Equipo, programa: int(o.programa, 0, 3) as Programa,
    desde: int(o.desde), hasta: int(o.hasta), receiptHash: str(o.receiptHash), index: int(o.index),
    ...(o.confirmed === undefined ? {} : { confirmed: oneOf(o.confirmed, ['issued', 'revoked'] as const) }),
  };
};
const pendingTx = (v: unknown): PendingTx => {
  const o = obj(v);
  return withoutUndefined({ kind: oneOf(o.kind, PENDING), hash: optStr(o.hash), receiptHash: optStr(o.receiptHash), startedAt: int(o.startedAt), sentAt: o.sentAt === undefined ? undefined : int(o.sentAt) });
};
const month = (v: unknown): Month => {
  const o = obj(v);
  const tx = o.paymentTx === undefined ? undefined : obj(o.paymentTx);
  return withoutUndefined({
    step: oneOf(o.step, STEPS), escrow: optStr(o.escrow), periodId: optStr(o.periodId), cupos: int(o.cupos),
    equipo: int(o.equipo, 1, 4) as Equipo, mascara: int(o.mascara, 0, 15), handed: arr(o.handed).map(str),
    counted: int(o.counted), approved: bool(o.approved), released: bool(o.released),
    countedBy: o.countedBy === undefined ? undefined : arr(o.countedBy).map(str),
    issuer: optStr(o.issuer), operatorId: optStr(o.operatorId), releaseTx: optStr(o.releaseTx), escrowAuthorization: optStr(o.escrowAuthorization),
    paymentTx: tx && withoutUndefined({ operation: str(tx.operation), hash: str(tx.hash), xdr: str(tx.xdr), expiresAt: int(tx.expiresAt), escrow: optStr(tx.escrow),
      relayAuthorization: optStr(tx.relayAuthorization), escrowAuthorization: optStr(tx.escrowAuthorization) }),
  });
};
const visit = (v: unknown): Visit => {
  const o = obj(v);
  const wallets: Visit['wallets'] = {};
  for (const [role, w] of Object.entries(obj(o.wallets))) {
    const ow = obj(w);
    wallets[oneOf(role, ROLES)] = { contractId: str(ow.contractId), credentialId: str(ow.credentialId) };
  }
  let accounts: Visit['accounts'];
  if (o.accounts !== undefined) {
    const oa = obj(o.accounts);
    if (Object.keys(oa).length !== ACCOUNTS.length) fail();
    accounts = { principal: keypair(oa.principal), contractor: keypair(oa.contractor), escrowAdmin: keypair(oa.escrowAdmin) };
  }
  let requests: Visit['requests'];
  if (o.requests !== undefined) {
    requests = {};
    for (const [id, r] of Object.entries(obj(o.requests))) {
      const or = obj(r);
      requests[id] = { secret: str(or.secret), commitment: str(or.commitment) };
    }
  }
  const credentials: Visit['credentials'] = {};
  for (const [id, c] of Object.entries(obj(o.credentials))) {
    const clean = credential(c);
    if (clean.certificationId !== id) fail();
    credentials[id] = clean;
  }
  return withoutUndefined({
    feeAccount: o.feeAccount === undefined ? undefined : keypair(o.feeAccount),
    wallets,
    accounts,
    requests,
    credentials,
    demoCrew: arr(o.demoCrew).map(credential),
    leaves: arr(o.leaves).map(str),
    month: o.month === undefined ? undefined : month(o.month),
    pending: arr(o.pending).map(pendingTx),
    presentations: o.presentations === undefined ? undefined : Object.fromEntries(Object.entries(obj(o.presentations)).map(([k, h]) => {
      const oh = obj(h);
      return [k, withoutUndefined({ certificationId: str(oh.certificationId), proof: str(oh.proof), publicSignals: arr(oh.publicSignals).map(str), nullifier: str(oh.nullifier), presentedRoot: str(oh.presentedRoot ?? oh.root), at: int(oh.at),
        evidence: oh.evidence === undefined ? undefined : obj(oh.evidence) })];
    })),
  });
};

// ── The three operations ──────────────────────────────────────────────────────────────────────────

/** Reads the visit of this tab; an empty visit if there is none or it cannot be read. */
export function loadVisit(store: VisitStore): Visit {
  let raw: string | null;
  try { raw = store.getItem(VISIT_KEY); } catch { return emptyVisit(); }
  if (raw === null) return emptyVisit();
  try {
    return visit(JSON.parse(raw));
  } catch {
    // Unknown shape or not JSON: discard it, keys included, and start over.
    try { store.removeItem(VISIT_KEY); } catch {}
    return emptyVisit();
  }
}

/** Writes the visit of this tab. Only the known fields are stored. */
export function saveVisit(store: VisitStore, v: Visit): void {
  store.setItem(VISIT_KEY, JSON.stringify(visit(v)));
}

/** Ends the visit: wallets, accounts, credentials, the month and pending transactions are gone from the tab. */
export function resetVisit(store: VisitStore): void {
  store.removeItem(VISIT_KEY);
}
