'use client';

import { useLang } from '@/lib/i18n';
import { ABEJAS } from '../arte';
import { PROOF_COPY } from '../operador/proofCopy';

/** A5 triggers this with the confirmation for the operator's own presentation. */
export default function MomentoPrueba({ counted }: { counted: boolean }) {
  const t = PROOF_COPY[useLang()];
  return <div role="status" className={counted ? 'm2-proof-moment' : 'sr-only'} data-proof-moment={counted || undefined}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {counted && <><img src={ABEJAS.etapa} alt="" width={72} height={72} /><strong>{t.status.counted}</strong></>}
  </div>;
}
