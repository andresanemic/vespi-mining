// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA } from './datos.ts';
import type { AcuerdoNecesidad, EstadoNecesidad, Interes, Necesidad } from './tipos';

type DatosNecesidad = Pick<Necesidad, 'titulo' | 'descripcion' | 'tema' | 'destino' | 'vence'>;

export function publicarNecesidad(datos: DatosNecesidad, duenoId: string, fecha: string): Necesidad {
  const titulo = datos.titulo.trim();
  if (!titulo) throw new Error('Escribe un título');
  const vence = Date.parse(datos.vence);
  if (!Number.isFinite(vence) || vence <= Date.parse(FECHA_MAQUETA.slice(0, 10))) throw new Error('Elige una fecha posterior a hoy');
  return { ...datos, titulo, duenoId, publicadaEn: fecha, estado: 'abierta', id: `necesidad-${duenoId}-${Date.parse(fecha)}` };
}

export function mostrarInteres(necesidad: Necesidad, personaId: string, nota: string, fecha: string, intereses: Interes[]): Interes {
  if (personaId === necesidad.duenoId) throw new Error('No puedes mostrar interés en tu propia necesidad.');
  if (intereses.some(i => i.necesidadId === necesidad.id && i.personaId === personaId)) throw new Error('Ya respondiste a esta necesidad.');
  if (!['abierta', 'con interesados'].includes(necesidad.estado) || necesidad.vence < fecha.slice(0, 10)) {
    throw new Error('La necesidad ya no recibe interesados.');
  }
  const texto = nota.trim();
  if (!texto) throw new Error('Escribe una nota corta.');
  return { necesidadId: necesidad.id, personaId, nota: texto, fecha };
}

type DatosAcuerdo = Pick<AcuerdoNecesidad, 'que' | 'cuando' | 'revision'>;

export function elegir(necesidad: Necesidad, interes: Interes, campos: DatosAcuerdo, actorId: string, fecha: string): AcuerdoNecesidad {
  if (necesidad.duenoId !== actorId) throw new Error('Solo quien publicó la necesidad puede elegir.');
  if (necesidad.estado !== 'con interesados' || necesidad.vence < fecha.slice(0, 10) ||
      interes.necesidadId !== necesidad.id || interes.descartado || interes.personaId === actorId) {
    throw new Error('Elige a una persona disponible.');
  }
  const { que, cuando, revision } = campos;
  if (!que.trim() || !cuando.trim() || !revision.trim()) throw new Error('Completa los tres campos del acuerdo.');
  return {
    necesidadId: necesidad.id, elegidoId: interes.personaId, estado: 'por confirmar', fecha,
    que: que.trim(), cuando: cuando.trim(), revision: revision.trim(),
  };
}

export function responderAcuerdo(acuerdo: AcuerdoNecesidad, personaId: string, respuesta: 'confirmado' | 'rechazado'): AcuerdoNecesidad {
  if (acuerdo.elegidoId !== personaId || acuerdo.estado !== 'por confirmar') throw new Error('Este acuerdo no espera tu respuesta.');
  if (respuesta !== 'confirmado' && respuesta !== 'rechazado') throw new Error('Elige una respuesta para el acuerdo.');
  return { ...acuerdo, estado: respuesta };
}

export function estadoNecesidad(necesidad: Necesidad, intereses: Interes[], acuerdos: AcuerdoNecesidad[], hoy: string): EstadoNecesidad {
  if (necesidad.estado === 'cerrada') return 'cerrada';
  const propios = acuerdos.filter(a => a.necesidadId === necesidad.id);
  if (propios.some(a => a.estado === 'confirmado')) return 'acordada';
  if (necesidad.vence.slice(0, 10) < hoy.slice(0, 10)) return 'vencida';
  const rechazados = new Set(propios.filter(a => a.estado === 'rechazado').map(a => a.elegidoId));
  return intereses.some(i => i.necesidadId === necesidad.id && !i.descartado && !rechazados.has(i.personaId)) ? 'con interesados' : 'abierta';
}

export function notasVisibles(necesidad: Necesidad, intereses: Interes[], actorId: string): Interes[] {
  return intereses.filter(i => i.necesidadId === necesidad.id && !i.descartado &&
    (actorId === necesidad.duenoId || actorId === i.personaId));
}
