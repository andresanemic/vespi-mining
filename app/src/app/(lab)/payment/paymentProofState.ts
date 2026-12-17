import { loadVisit, type VisitStore } from '@/lib/chain/visit';

const KEY = 'vespi-mining-payment-proof';

type Result = { state: 'waiting'; since: number } | { state: 'rejected' | 'registry-updated' };

export function setPaymentProofState(store: VisitStore, result: Result | null) {
  const visit = loadVisit(store);
  const periodId = visit.month?.periodId;
  const handedAt = periodId && visit.presentations?.[periodId.toLowerCase()]?.at;
  if (result && periodId && typeof handedAt === 'number') {
    store.setItem(KEY, JSON.stringify({ ...result, periodId, handedAt }));
  } else {
    store.removeItem(KEY);
  }
}

export function paymentProofState(store: VisitStore, periodId: string, handedAt?: number): Result | undefined {
  if (handedAt === undefined) return;
  try {
    const result = JSON.parse(store.getItem(KEY) ?? 'null');
    if (!result || result.periodId !== periodId || result.handedAt !== handedAt) return;
    if (result.state === 'waiting' && Number.isFinite(result.since)) return { state: 'waiting', since: result.since };
    if (result.state === 'rejected' || result.state === 'registry-updated') return { state: result.state };
  } catch {
    // The proof and its confirmation still come from the visit.
  }
}
