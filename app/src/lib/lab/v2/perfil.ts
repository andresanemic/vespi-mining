// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
import type { Persona, Recibo } from '../three-step';
import type { Actor, CampoPerfil, CierreSolicitud, MotivoCierre, PerfilV2 } from './tipos';

export function puedeVer(perfil: PerfilV2, persona: Persona, actorId: string, campo: CampoPerfil): boolean {
  if (actorId === persona.id) return true;
  return perfil.personaId === persona.id && perfil.visibilidad[campo] === 'area' &&
    personasV2.some(actor => actor.id === actorId && actor.area === persona.area);
}

export function vistaPersona(perfil: PerfilV2, persona: Persona, actorId: string): Partial<Persona> & { autorizaciones?: string[] } {
  const { id, nombre, area, rol, rut, cargo, grupo } = persona;
  return {
    id, nombre, area, rol,
    ...(puedeVer(perfil, persona, actorId, 'rut') && { rut }),
    ...(puedeVer(perfil, persona, actorId, 'cargo') && { cargo }),
    ...(puedeVer(perfil, persona, actorId, 'grupo') && { grupo }),
    ...(puedeVer(perfil, persona, actorId, 'autorizaciones') && { autorizaciones: perfil.destacadas }),
  };
}

export function cerrarSolicitud(recibo: Recibo, actor: Actor, motivo: MotivoCierre, fecha: string, nota?: string): CierreSolicitud {
  if ((actor.rol !== 'operador' && actor.rol !== 'instructor') || !recibo.pasos.some(p => p.rol === actor.rol && p.personaId === actor.personaId)) {
    throw new Error('Solo el operador o el instructor de la solicitud pueden cerrarla.');
  }
  if (recibo.pasos[1].fecha || recibo.pasos[2].fecha || recibo.devoluciones?.length) {
    throw new Error('La solicitud ya pasó por certificación.');
  }
  if (!['No se presentó', 'Se reprogramó', 'Otro'].includes(motivo)) throw new Error('Elige el motivo de cierre.');
  return { reciboId: recibo.id, motivo, fecha, ...(nota?.trim() && { nota: nota.trim() }) };
}
