'use client';

// El estado de la revisión de calidad de un certificado validado, escrito: en revisión, revisado o anulado
// con su fecha y su motivo. Lo muestran el certificado en la app y su verificación pública.
import { estadoCalidad } from '@/lib/lab/v2/calidad';
import type { Recibo } from '@/lib/lab/three-step';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';
import { useMaqueta } from '../useMaqueta';

const TEXTO = { 'en-revision': 'En revisión de calidad', revisada: 'Revisado', anulada: 'Anulado' } as const;
const es = { estado: TEXTO as Record<keyof typeof TEXTO, string>, aparte: 'La autorización ya está vigente. La revisión de calidad es un control aparte.', motivo: 'Motivo: ' };
const en: typeof es = {
  estado: { 'en-revision': 'In quality review', revisada: 'Reviewed', anulada: 'Revoked' },
  aparte: 'The authorization is already valid. The quality review is a separate check.', motivo: 'Reason: ',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function EstadoCalidad({ recibo }: { recibo: Recibo }) {
  const { estado } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const actual = estadoCalidad(recibo.id, estado);
  if (!actual) return null;
  const registro = estado.calidad[recibo.id];
  if (actual !== 'anulada') return <p className="m2-calidad" data-calidad={actual}>{t.estado[actual]}{actual === 'en-revision' && <small>{t.aparte}</small>}</p>;
  // La fecha de la anulación la dice el sello del certificado; aquí va solo el motivo, sin otra caja.
  return registro?.motivo ? <p className="m2-calidad" data-calidad="anulada">{t.motivo}{mensaje(registro.motivo, lang)}</p> : null;
}

