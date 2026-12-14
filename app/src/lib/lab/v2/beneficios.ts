// Elegibilidad. El registro hace elegible y la calidad decide: la app muestra
// qué cumple y qué le falta a la persona, y nunca dice que ganó algo. Es por umbral, no para los mejores.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { operadoresDe, pasesActuales, promedioInstructor, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { indiceCumplimiento } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { destinatarios, paraPersona } from './material.ts';
import type { Persona } from '../three-step';
import type { EstadoMaqueta } from './tipos';

export const UMBRAL_INDICE = 80;
export const UMBRAL_NOTA = 5.5;
const ANIO = 365 * 86_400_000;
export type Elegibilidad = { elegible: boolean; cumple: string[]; falta: string[] };
type Pase = { personaId: string; reciboId: string; vence: string };

const anuladaReciente = (estado: EstadoMaqueta, hoy: string, deQuien: (reciboId: string) => boolean) =>
  Object.entries(estado.calidad).some(([reciboId, c]) => c.estado === 'anulada' && deQuien(reciboId) &&
    Date.parse(hoy) - Date.parse(c.fecha ?? hoy) <= ANIO);

/** `null` para la jefatura, que no tiene elegibilidad. Las frases dicen qué cumple la persona o qué puede hacer. */
export function elegibilidad(personaId: string, estado: EstadoMaqueta, hoy: string): Elegibilidad | null {
  const persona: Persona | undefined = personasV2.find((p: Persona) => p.id === personaId);
  if (!persona || persona.rol === 'jefatura') return null;
  const cumple: string[] = [];
  const falta: string[] = [];
  const anota = (ok: boolean, si: string, no: string) => { (ok ? cumple : falta).push(ok ? si : no); };
  const recibo = (id: string) => estado.recibos.find(r => r.id === id);

  if (persona.rol === 'operador') {
    const propios: Pase[] = pasesActuales(estado).filter((p: Pase) => p.personaId === personaId);
    const vencidas = propios.filter(p => vigencia(p.vence, hoy).estado === 'vencido');
    if (!propios.length) falta.push('Tener una autorización vigente');
    else if (vencidas.length) for (const p of vencidas) falta.push(`Renovar tu autorización de ${recibo(p.reciboId)?.equipo ?? 'tu equipo'}`);
    else cumple.push('Todas tus autorizaciones vigentes');
    const { total: indice, componentes } = indiceCumplimiento(personaId, estado) as { total: number | null; componentes: Record<'autorizaciones' | 'renovaciones' | 'lecturas' | 'brechas', number> };
    // Qué lo sube: lo que la persona tiene pendiente en cada una de sus cuatro partes.
    const comoSube = ([['autorizaciones', 'tener tus autorizaciones vigentes'], ['renovaciones', 'pedir la renovación de lo que vence'],
      ['lecturas', 'confirmar tus lecturas'], ['brechas', 'cerrar tus brechas con tu instructor']] as const)
      .filter(([parte]) => componentes[parte] < 25).map(([, accion]) => accion);
    const lista = comoSube.length > 1 ? comoSube.slice(0, -1).join(', ') + ' y ' + comoSube.at(-1) : comoSube[0];
    anota(indice !== null && indice >= UMBRAL_INDICE, `Índice de cumplimiento de ${UMBRAL_INDICE} o más`,
      indice === null ? 'Tener registros para calcular tu índice de cumplimiento'
        : `Llegar a ${UMBRAL_INDICE} en tu índice de cumplimiento (hoy ${indice}).${lista ? ` Sube al ${lista}.` : ''}`);
    const porLeer = estado.materiales.filter(m => paraPersona(m.destino, persona) && !estado.lecturas[m.id]?.includes(personaId));
    if (porLeer.length) for (const m of porLeer) falta.push(`Confirmar la lectura de «${m.titulo}»`);
    else cumple.push('Lecturas confirmadas');
    anota(!anuladaReciente(estado, hoy, id => recibo(id)?.alumnoId === personaId), 'Sin certificaciones anuladas en los últimos doce meses',
      'Tienes una certificación anulada en los últimos doce meses');
  } else {
    const validadas = estado.recibos.filter(r => r.pasos[1].personaId === personaId && r.pasos[2].fecha && !estado.cierres.some(c => c.reciboId === r.id));
    anota(!anuladaReciente(estado, hoy, id => recibo(id)?.pasos[1].personaId === personaId), 'Sin certificaciones anuladas en los últimos doce meses',
      'Tienes una certificación anulada en los últimos doce meses');
    const revisadas = validadas.filter(r => estado.calidad[r.id]?.estado === 'revisada').length;
    anota(validadas.length > 0 && revisadas * 2 >= validadas.length, 'La mitad o más de tus certificaciones ya revisadas',
      validadas.length ? `Que se revise la mitad de tus certificaciones (van ${revisadas} de ${validadas.length})` : 'Tener certificaciones validadas');
    const notas = estado.evaluacionesInstructor.filter(e => e.instructorId === personaId);
    const promedio: number | null = promedioInstructor(estado.evaluacionesInstructor, personaId);
    anota(notas.length >= 3 && promedio !== null && promedio >= UMBRAL_NOTA, 'Evaluación de tus alumnos de 5,5 o más',
      notas.length < 3 ? `Tener 3 evaluaciones de tus alumnos (van ${notas.length})` : 'Llegar a 5,5 en la evaluación de tus alumnos');
    const documentos = estado.materiales.filter(m => m.autorId === personaId);
    const leidos = documentos.every(m => {
      const para: string[] = destinatarios(m.destino, personasV2);
      return !para.length || para.filter(id => estado.lecturas[m.id]?.includes(id)).length * 2 >= para.length;
    });
    anota(leidos, 'Tus documentos, con la mitad o más de lectura confirmada', 'Que la mitad de los destinatarios confirme la lectura de tus documentos');
  }
  return { elegible: falta.length === 0, cumple, falta };
}

/** Beneficio de grupo: solo si el grupo tiene al menos una persona y todas son elegibles. `null` con el grupo vacío. */
export function elegibilidadGrupo(area: Persona['area'], grupo: Persona['grupo'], estado: EstadoMaqueta, hoy: string): { alDia: number; total: number; elegible: boolean } | null {
  const miembros: Persona[] = operadoresDe(area).filter((p: Persona) => p.grupo === grupo);
  if (!miembros.length) return null;
  const alDia = miembros.filter(p => elegibilidad(p.id, estado, hoy)?.elegible).length;
  return { alDia, total: miembros.length, elegible: alDia === miembros.length };
}
