import type { ReactNode } from 'react';
import { CaretRight } from '@phosphor-icons/react';
import { useLang } from '@/lib/i18n';
import { EQUIPOS } from '@/lib/chain/catalog';
import type { Equipo } from '@/lib/chain/visit';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import type { ViewRole } from '@/lib/lab/v2/roles-vista';
import { NOMBRE_ROL, useMaqueta } from '../useMaqueta';
import { Escena } from '../comun/Camino';
import AvisoDemo from '../comun/AvisoDemo';
import { usePaymentCopy } from './paymentCopy';

export function PaymentHome({ company, children }: { company: string; children: ReactNode }) {
  const t = usePaymentCopy();
  return <Escena titulo="payment-home" abeja="pausa" corta clase="payment-home">
    <AvisoDemo />
    <p className="m2-sobrelinea">{t.month}</p>
    <h1 id="payment-home" data-titulo-seccion tabIndex={-1}>{company}</h1>
    {children}
  </Escena>;
}

export function Coverage({ count, slots, equipment }: { count: number; slots: number; equipment?: Equipo }) {
  const lang = useLang();
  const t = usePaymentCopy();
  if (!slots) return null;
  const text = t.covered(count, slots);
  return <div className="payment-coverage">
    <p className="payment-count">{text}</p>
    {equipment && <p className="m2-nota">{etiqueta('equipo', EQUIPOS[equipment], lang)}</p>}
    <progress value={count} max={slots} aria-label={text} />
  </div>;
}

export function PaymentAction({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="mobile-action v-accion" onClick={onClick} disabled={disabled}>
    {children}<CaretRight aria-hidden="true" size={18} />
  </button>;
}

export function NextRole({ role, section, detail, children }: { role: ViewRole; section?: string; detail?: string; children?: ReactNode }) {
  const lang = useLang();
  const t = usePaymentCopy();
  const { cambiarRol, firmando } = useMaqueta();
  return <div className="payment-next">
    {children && <p className="m2-camino-frase" data-que-sigue={role}>{children}</p>}
    <PaymentAction onClick={() => cambiarRol(role, section, detail)} disabled={firmando}>{t.viewAs(NOMBRE_ROL[lang][role])}</PaymentAction>
  </div>;
}

export function WaitStatus({ children, since }: { children: ReactNode; since: number }) {
  const lang = useLang();
  const t = usePaymentCopy();
  const time = new Intl.DateTimeFormat(lang === 'es' ? 'es-CL' : 'en-US', { timeStyle: 'medium' }).format(since);
  return <p className="m2-nota payment-note" role="status">{children} <time dateTime={new Date(since).toISOString()}>{t.since(time)}</time></p>;
}
