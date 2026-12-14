// Quién ve qué. Los datos de trabajo de una persona los ven ella, su
// instructor y la jefatura de su área; ningún par. Todo lo que se abre por URL pasa por `puedeAbrir`: las listas
// ya filtraban, las hojas no (revisión de jueces). La visibilidad campo por campo del perfil sigue en `perfil.ts`.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { paraPersona } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { instructorDe } from './tramite.ts';
import type { Persona } from '../three-step';
import type { Actor, EstadoMaqueta } from './tipos';

const persona = (id: string): Persona | undefined => personasV2.find((p: Persona) => p.id === id);

/** Los datos de trabajo de `sujetoId` (etapa, autorizaciones, índice, lecturas, brechas…) son visibles para `actor`. */
export function veTrabajo(actor: Actor, sujetoId: string, estado: EstadoMaqueta): boolean {
  if (actor.personaId === sujetoId) return true;
  if (actor.rol === 'instructor') return !!estado.asignados[sujetoId] && instructorDe(sujetoId, estado) === actor.personaId;
  if (actor.rol === 'jefatura') return !!persona(sujetoId) && persona(actor.personaId)?.area === persona(sujetoId)?.area;
  return false;
}

/** Si `actor` puede abrir esa hoja. Un identificador que no existe no se abre para nadie. */
export function puedeAbrir(actor: Actor, tipo: 'certificado' | 'documento' | 'validar' | 'alumno' | 'persona', id: string, estado: EstadoMaqueta): boolean {
  if (tipo === 'alumno') return actor.rol === 'instructor' && veTrabajo(actor, id, estado);
  // La ficha de una persona en Equipo: solo la jefatura de su área. De las otras áreas ve cifras, no fichas.
  if (tipo === 'persona') return actor.rol === 'jefatura' && persona(id)?.rol === 'operador' && veTrabajo(actor, id, estado);
  if (tipo === 'documento') {
    const material = estado.materiales.find(m => m.id === id);
    const quien = persona(actor.personaId);
    if (!material || !quien) return false;
    // La jefatura abre los documentos que llegan a su área: las señales la llevan a ellos.
    if (actor.rol === 'jefatura') return material.destino.tipo === 'todos' || material.destino.area === quien.area;
    return material.autorId === actor.personaId || paraPersona(material.destino, quien);
  }
  const recibo = estado.recibos.find(r => r.id === id) ?? estado.solicitudes.find(s => s.recibo.id === id)?.recibo;
  if (!recibo) return false;
  // La hoja de validar sigue abierta mientras corre la firma y aparece el sello: que el certificado todavía
  // espere la tercera firma lo decide el reductor, no este permiso.
  if (tipo === 'validar') return actor.rol === 'jefatura' && veTrabajo(actor, recibo.alumnoId, estado);
  return veTrabajo(actor, recibo.alumnoId, estado) || recibo.pasos.some(p => p.personaId === actor.personaId && !!p.fecha);
}

// Una lista muestra lo mismo que su hoja deja abrir.
export function documentosVisibles(actor: Actor, estado: EstadoMaqueta) {
  return estado.materiales.filter(m => puedeAbrir(actor, 'documento', m.id, estado));
}

/** Los desvíos que `actor` ve: los propios, los de sus alumnos o los de su área. Es la regla con que el reductor deja moverlos. */
export function desviosVisibles(actor: Actor, estado: EstadoMaqueta) {
  return estado.desvios.filter(d => veTrabajo(actor, d.operadorId, estado));
}
