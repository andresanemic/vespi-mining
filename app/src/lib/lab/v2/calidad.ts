// Revisión de calidad: «Lo que firmas será revisado», y ocurre. Toda certificación con sus tres
// firmas queda en revisión hasta que la jefatura del área registra «Revisada» o «Anulada». Nada se borra.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
import type { Persona, Recibo } from '../three-step';
import type { Calidad, EstadoMaqueta } from './tipos';

export function estadoCalidad(reciboId: string, estado: EstadoMaqueta): Calidad['estado'] | null {
  const recibo = estado.recibos.find(r => r.id === reciboId);
  if (!recibo?.pasos[2].fecha || estado.cierres.some(c => c.reciboId === reciboId)) return null;
  return estado.calidad[reciboId]?.estado ?? 'en-revision';
}

/** Certificaciones del área de esa jefatura que esperan su revisión de calidad, de la más antigua a la más nueva. */
export function porRevisar(jefaturaId: string, estado: EstadoMaqueta): Recibo[] {
  const area = personasV2.find((p: Persona) => p.id === jefaturaId && p.rol === 'jefatura')?.area;
  if (!area) return [];
  const delArea = (id: string) => personasV2.some((p: Persona) => p.id === id && p.area === area);
  return estado.recibos.filter(r => delArea(r.alumnoId) && estadoCalidad(r.id, estado) === 'en-revision')
    .sort((a, b) => (a.pasos[2].fecha ?? '').localeCompare(b.pasos[2].fecha ?? ''));
}
