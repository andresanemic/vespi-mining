import type { Credential, Equipo, Month, MonthStep, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';

export const CONTROL_DATE = 20261207;

export type Slots = { equipo: Equipo; cantidad: number; mascara: number };
export type Coverage = { ok: true } | { ok: false; reason: 'equipment' | 'too-many' | 'programs' };
export type MonthDeps = {
  store: VisitStore;
  accounts: () => Promise<unknown>;
  deploy: () => Promise<string>;
  setApprover: (escrow: string) => Promise<unknown>;
  openPeriod: (month: Month, issuer: string) => Promise<string>;
  fund: (escrow: string) => Promise<unknown>;
  demoProofs: () => Promise<unknown>;
};

export function canCover(slots: Slots, crew: Credential[]): Coverage {
  const current = [...new Map(crew.filter(c => c.confirmed !== 'revoked' && c.desde <= CONTROL_DATE && CONTROL_DATE <= c.hasta)
    .map(c => [c.certificationId, c])).values()];
  const equipped = current.filter(c => c.equipo === slots.equipo);
  if (!equipped.length) return { ok: false, reason: 'equipment' };
  if (!Number.isInteger(slots.cantidad) || slots.cantidad < 1 || slots.cantidad > equipped.length) return { ok: false, reason: 'too-many' };
  if (!Number.isInteger(slots.mascara) || slots.mascara < 1 || slots.mascara > 15
    || equipped.filter(c => (slots.mascara & (1 << c.programa)) !== 0).length < slots.cantidad) return { ok: false, reason: 'programs' };
  return { ok: true };
}

export function approvalAction(month: Pick<Month, 'counted' | 'cupos' | 'approved' | 'released'>, contractAvailable = true): 'contract' | 'manual' | null {
  if (month.cupos < 1 || month.counted < month.cupos || month.approved || month.released) return null;
  return contractAvailable ? 'contract' : 'manual';
}

export class MonthStepError extends Error {
  readonly step: MonthStep;
  constructor(step: MonthStep, cause: unknown) {
    super(`Month creation stopped at ${step}`, { cause });
    this.step = step;
    this.name = 'MonthStepError';
  }
}

const creating = new WeakMap<VisitStore, Promise<Month>>();
export function createMonth(slots: Slots, onStep: (step: MonthStep) => void, deps: MonthDeps): Promise<Month> {
  const active = creating.get(deps.store);
  if (active) return active;
  const task = createOnce(slots, onStep, deps).finally(() => creating.delete(deps.store));
  creating.set(deps.store, task);
  return task;
}

async function createOnce(slots: Slots, onStep: (step: MonthStep) => void, deps: MonthDeps): Promise<Month> {
  const { store } = deps;
  const visit = loadVisit(store);
  let month = visit.month;
  if (month && (month.equipo !== slots.equipo || month.cupos !== slots.cantidad || month.mascara !== slots.mascara)) {
    throw new Error('The month already has different slots');
  }
  if (!month) {
    const issuer = visit.wallets.jefatura?.contractId;
    const operators = Object.values(visit.credentials).filter(c => c.confirmed === 'issued');
    if (!issuer || !operators.length) throw new Error('Create the visit credential before opening the month');
    const operatorSlot = { ...slots, cantidad: 1 };
    const eligible = operators.filter(c => canCover(operatorSlot, [c]).ok);
    const operator = eligible.find(c => canCover(slots, [...visit.demoCrew, c]).ok);
    if (!operator) {
      const coverage = eligible.length ? canCover(slots, [...visit.demoCrew, eligible[0]]) : canCover(operatorSlot, operators);
      throw new Error(`The crew cannot cover these slots: ${coverage.ok ? 'credential' : coverage.reason}`);
    }
    month = { issuer, operatorId: operator.certificationId, step: 'accounts', cupos: slots.cantidad, equipo: slots.equipo,
      mascara: slots.mascara, handed: [], counted: 0, approved: false, released: false };
    saveVisit(store, { ...visit, month });
  }
  while (month.step !== 'done') {
    const step = month.step;
    onStep(step);
    let next: Partial<Month> = {};
    try {
      switch (step) {
        case 'accounts': await deps.accounts(); next = { step: 'deploy' }; break;
        case 'deploy': next = { step: 'approver', escrow: await deps.deploy() }; break;
        case 'approver': await deps.setApprover(month.escrow!); next = { step: 'period' }; break;
        case 'period': next = { step: 'fund', periodId: await deps.openPeriod(month, month.issuer!) }; break;
        case 'fund': await deps.fund(month.escrow!); next = { step: 'demo-proofs' }; break;
        case 'demo-proofs': await deps.demoProofs(); next = { step: 'done' }; break;
      }
    } catch (cause) {
      throw new MonthStepError(step, cause);
    }
    const latest = loadVisit(store);
    if (!latest.month || latest.month.step !== step) throw new Error('The visit changed during month creation');
    month = { ...latest.month, ...next, paymentTx: undefined };
    saveVisit(store, { ...latest, month });
  }
  onStep('done');
  return month;
}
