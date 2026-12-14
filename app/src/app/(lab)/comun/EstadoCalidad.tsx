'use client';

// El estado de la revisión de calidad de un certificado validado, escrito: en revisión, revisado o anulado
// con su fecha y su motivo. Lo muestran el certificado en la app y su verificación pública.
import { estadoCalidad } from '@/lib/lab/v2/calidad';
import type { Recibo } from '@/lib/lab/three-step';
import { useMaqueta } from '../useMaqueta';

const TEXTO = { 'en-revision': 'En revisión de calidad', revisada: 'Revisado', anulada: 'Anulado' } as const;

export default function EstadoCalidad({ recibo }: { recibo: Recibo }) {
  const { estado } = useMaqueta();
  const actual = estadoCalidad(recibo.id, estado);
  if (!actual) return null;
  const registro = estado.calidad[recibo.id];
  if (actual !== 'anulada') return <p className="m2-calidad" data-calidad={actual}>{TEXTO[actual]}{actual === 'en-revision' && <small>La autorización ya está vigente. La revisión de calidad es un control aparte.</small>}</p>;
  // La fecha de la anulación la dice el sello del certificado; aquí va solo el motivo, sin otra caja.
  return registro?.motivo ? <p className="m2-calidad" data-calidad="anulada">Motivo: {registro.motivo}</p> : null;
}

