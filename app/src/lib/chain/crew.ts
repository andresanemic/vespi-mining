import type { SnarkProof } from './formats';
import type { Month, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { generateProof, handedFor } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { CONTROL_DATE } from './month.ts';

export type CrewNetwork = {
  root: (issuer: string) => Promise<bigint | null>;
  context: (periodId: string) => Promise<bigint>;
  submissionCounted: (periodId: string, nullifier: string) => Promise<boolean>;
  submit: (periodId: string, proof: SnarkProof, nullifier: string) => Promise<unknown>;
  period: (periodId: string) => Promise<{ count: number; approved: boolean }>;
  approve: (periodId: string, role: 'principal' | 'contractor') => Promise<unknown>;
};

const inFlight = new WeakMap<VisitStore, Promise<unknown>>();

export function crewPayments(store: VisitStore, chain: CrewNetwork, artifacts?: { wasm: string; zkey: string }) {
  function current() {
    const month = loadVisit(store).month;
    if (!month?.periodId || !month.issuer) throw new Error('Open the month before sending proofs');
    return { ...month, periodId: month.periodId, issuer: month.issuer };
  }

  function update(periodId: string, change: (month: Month) => Month) {
    const visit = loadVisit(store);
    if (!visit.month || visit.month.periodId !== periodId) throw new Error('The visit changed during payment');
    saveVisit(store, { ...visit, month: change(visit.month) });
  }

  function run<T>(action: () => Promise<T>): Promise<T> {
    const prior = inFlight.get(store) ?? Promise.resolve();
    const next = prior.catch(() => {}).then(action);
    inFlight.set(store, next);
    return next.finally(() => { if (inFlight.get(store) === next) inFlight.delete(store); });
  }

  async function refresh(periodId: string) {
    const status = await chain.period(periodId);
    update(periodId, m => ({ ...m, counted: Math.max(m.counted, status.count), approved: m.approved || status.approved }));
    return { count: status.count, approved: status.approved };
  }

  async function submitProof(periodId: string, certificationId: string, proof: SnarkProof, nullifier: string) {
    if (!await chain.submissionCounted(periodId, nullifier)) await chain.submit(periodId, proof, nullifier);
    if (!await chain.submissionCounted(periodId, nullifier)) throw new Error('The proof is still waiting to be counted');
    update(periodId, m => ({ ...m, countedBy: [...new Set([...(m.countedBy ?? []), certificationId])],
      paymentTx: m.paymentTx?.operation === `submit:${nullifier}` ? undefined : m.paymentTx,
    }));
  }

  async function approve(periodId: string, role: 'principal' | 'contractor') {
    const status = await refresh(periodId);
    if (status.approved) {
      update(periodId, m => ({ ...m, paymentTx: m.paymentTx?.operation === 'approve' ? undefined : m.paymentTx }));
      return status;
    }
    if (status.count < current().cupos) return status;
    await chain.approve(periodId, role);
    const approved = await refresh(periodId);
    if (!approved.approved) throw new Error('The approval is still waiting for confirmation');
    update(periodId, m => ({ ...m, paymentTx: m.paymentTx?.operation === 'approve' ? undefined : m.paymentTx }));
    return approved;
  }

  return {
    sendDemoProofs: () => run(async () => {
      const month = current();
      if (month.step !== 'demo-proofs') throw new Error('Fund the month before sending the demonstration proofs');
      const context = await chain.context(month.periodId);
      for (const credential of loadVisit(store).demoCrew) {
        const id = credential.certificationId;
        if (current().countedBy?.includes(id) || credential.equipo !== month.equipo || !(month.mascara & (1 << credential.programa))) continue;
        const root = await chain.root(month.issuer);
        if (root === null) throw new Error('The period issuer has no credential root');
        const generated = await generateProof({ certificationId: id, root, equipo: month.equipo, mascara: month.mascara,
          fechaControl: CONTROL_DATE, contexto: context }, { store, ...artifacts });
        await submitProof(month.periodId, id, generated.proof, generated.nullifier);
      }
      return approve(month.periodId, 'contractor');
    }),
    sendProofs: () => run(async () => {
      const month = current();
      if (month.step !== 'done') throw new Error('Finish creating the month before sending proofs');
      const handed = handedFor(store, month.periodId);
      if (handed && handed.certificationId === month.operatorId && !month.countedBy?.includes(handed.certificationId)) {
        if (await chain.submissionCounted(month.periodId, handed.nullifier) || (await chain.root(month.issuer))?.toString() === handed.presentedRoot) {
          await submitProof(month.periodId, handed.certificationId, handed.proof, handed.nullifier);
        }
      }
      return approve(month.periodId, 'contractor');
    }),
    requestApproval: () => run(async () => {
      const month = current();
      if (month.step !== 'done') throw new Error('Finish creating the month before requesting approval');
      const status = await approve(month.periodId, 'principal');
      if (!status.approved) throw new Error('The month still has open slots');
    }),
  };
}
