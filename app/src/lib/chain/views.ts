import type { Visit } from './visit';

/** Supply the roster in display order. The ids match the certificates held by the visit. */
export type PaymentViewState = { crew: readonly { id: string; nombre: string }[] };

export function principalView(_state: unknown, visit: Visit): {
  cupos: number; cubiertos: number; pago: 'none' | 'held' | 'approved' | 'released'; monto: string; escrowUrl: string;
} {
  const month = visit.month;
  let pago: 'none' | 'held' | 'approved' | 'released' = 'none';
  if (month?.step === 'demo-proofs' || month?.step === 'done') pago = 'held';
  if (month?.approved) pago = 'approved';
  if (month?.released) pago = 'released';
  return {
    cupos: month?.cupos ?? 0, cubiertos: month?.counted ?? 0, pago,
    monto: month?.escrow ? '100 XLM' : '',
    escrowUrl: month?.escrow ? `https://viewer.trustlesswork.com/${encodeURIComponent(month.escrow)}?network=testnet` : '',
  };
}

export function contractorView(state: PaymentViewState, visit: Visit): {
  crew: { nombre: string; estado: 'sent' | 'missing' }[]; cubiertos: number; cupos: number;
} {
  const month = visit.month;
  const counted = new Set(month?.countedBy ?? []);
  return {
    crew: state.crew.map(({ id, nombre }) => ({ nombre, estado: counted.has(id) ? 'sent' : 'missing' })),
    cubiertos: month?.counted ?? 0, cupos: month?.cupos ?? 0,
  };
}
