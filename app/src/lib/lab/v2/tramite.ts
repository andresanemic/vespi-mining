// Quién acompaña a quién y en manos de quién está un trámite («nadie espera sin saber»).
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { instructorPorDefecto, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { siguienteRol } from '../three-step.ts';
import type { Persona, Recibo, Rol } from '../three-step';
import type { EstadoMaqueta, Hecho } from './tipos';

/** El instructor de una persona: el que la incorporó o, si nadie lo hizo, el de su área y su grupo. */
export function instructorDe(personaId: string, estado: EstadoMaqueta): string {
  const persona: Persona | undefined = personasV2.find((p: Persona) => p.id === personaId);
  return estado.asignados[personaId]?.instructorId ?? (persona ? instructorPorDefecto(persona) : 'instructor');
}

/** Los alumnos de un instructor: las personas incorporadas que él acompaña. */
export function alumnosDe(instructorId: string, estado: EstadoMaqueta): Persona[] {
  return personasV2.filter((p: Persona) => p.rol === 'operador' && estado.asignados[p.id] && instructorDe(p.id, estado) === instructorId);
}

/** Los hechos de un trámite (o las lecturas de un documento), del más antiguo al más reciente. */
export function hechosDe(ref: string, estado: EstadoMaqueta): Hecho[] {
  return estado.hechos.filter(h => h.ref === ref).sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}

/** Quién tiene ahora un trámite y desde cuándo, contando desde su último hecho y no desde que se creó.
 * `null` cuando ya no espera a nadie: validado, cerrado o rechazado. */
export function enManosDe(recibo: Recibo, estado: EstadoMaqueta): { rol: Rol; personaId: string; desde: string } | null {
  if (estado.cierres.some(c => c.reciboId === recibo.id)) return null;
  if (estado.solicitudes.some(s => s.recibo.id === recibo.id && s.decision?.estado === 'rechazada')) return null;
  const rol: Rol | null = siguienteRol(recibo);
  if (!rol) return null;
  const desde = hechosDe(recibo.id, estado).filter(h => h.tipo !== 'lectura').at(-1)?.fecha ?? recibo.pasos[0].fecha ?? '';
  return { rol, personaId: recibo.pasos.find(p => p.rol === rol)!.personaId, desde };
}
