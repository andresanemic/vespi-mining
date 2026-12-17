'use client';

import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { canCover, MonthStepError, type Slots } from '@/lib/chain/month';
import { emptyVisit, loadVisit, type MonthStep, type Visit } from '@/lib/chain/visit';
import { cadena } from '../comun/firmas';
import { useMaqueta } from '../useMaqueta';
import { setPaymentProofState } from './paymentProofState';

type Operation = 'create' | 'send' | 'approve' | 'release' | 'refresh';
type Notice = { op: Operation; since?: number; step?: MonthStep; message?: 'failed' | 'not-handed' | 'renew-proof' };
type Chain = Awaited<ReturnType<typeof cadena>>;

const Context = createContext<ReturnType<typeof usePaymentState> | null>(null);

export function hasVisitCredential(visit: Visit) {
  return !!visit.wallets.jefatura?.contractId && Object.values(visit.credentials).some(c => c.confirmed === 'issued');
}

export function slotCoverage(slots: Slots, visit: Visit) {
  const eligible = Object.values(visit.credentials).filter(c => c.confirmed === 'issued');
  const slot = { ...slots, cantidad: 1 };
  const operator = canCover(slot, eligible);
  if (!operator.ok) return operator;
  const candidates = eligible.filter(c => canCover(slot, [c]).ok);
  const results = candidates.map(c => canCover(slots, [...visit.demoCrew, c]));
  return results.find(result => result.ok) ?? results[0] ?? operator;
}

function usePaymentState() {
  const { lista, setFirmando } = useMaqueta();
  const [notice, setNotice] = useState<Notice>();
  const locked = useRef(false);
  const visit = lista ? loadVisit(sessionStorage) : emptyVisit();

  async function run(op: Operation, action: (chain: Chain, since: number) => Promise<Notice['message'] | void>) {
    if (locked.current) return false;
    locked.current = true;
    const since = Date.now();
    setNotice({ op, since });
    if (op !== 'refresh') setFirmando(true);
    try {
      const message = await action(await cadena(), since);
      setNotice(message ? { op, message } : undefined);
      return true;
    } catch (error) {
      setNotice({ op, message: 'failed', step: error instanceof MonthStepError ? error.step : undefined });
      return false;
    } finally {
      if (op !== 'refresh') setFirmando(false);
      locked.current = false;
    }
  }

  return {
    visit, notice, clear: () => setNotice(undefined),
    create: (slots: Slots) => run('create', async (chain, since) => {
      await chain.createMonth(slots, step => setNotice({ op: 'create', step, since }));
    }),
    send: () => run('send', async (chain, since) => {
      setPaymentProofState(sessionStorage, { state: 'waiting', since });
      let result: Awaited<ReturnType<Chain['sendProofs']>>;
      try {
        result = await chain.sendProofs();
      } finally {
        setPaymentProofState(sessionStorage, null);
      }
      if (result.operator === 'not-handed') return 'not-handed';
      if (result.operator === 'stale' || result.operator === 'invalid') {
        setPaymentProofState(sessionStorage, { state: result.operator === 'stale' ? 'registry-updated' : 'rejected' });
        return 'renew-proof';
      }
    }),
    approve: () => run('approve', async chain => { await chain.requestApproval(); }),
    release: () => run('release', async chain => { await chain.release(); }),
    refresh: () => run('refresh', async chain => { await chain.refreshPayment(); }),
  };
}

export function PaymentProvider({ children }: { children: ReactNode }) {
  const value = usePaymentState();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePayment() {
  const payment = useContext(Context);
  if (!payment) throw new Error('PaymentProvider is missing');
  return payment;
}
