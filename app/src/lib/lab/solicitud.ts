import type { Recibo } from './three-step';

export type Solicitud = {
  recibo: Recibo;
  fecha: string;
  vinculo?: { de: string; para: string; necesidad: string; certificable: boolean };
  decision?: { estado: 'aceptada'; comentario?: string } | { estado: 'rechazada'; motivo: string };
};

export function decidirSolicitud(solicitud: Solicitud, estado: 'aceptada' | 'rechazada', motivo = ''): Solicitud {
  if (solicitud.decision) throw new Error('La solicitud ya fue respondida.');
  const razon = motivo.trim();
  if (estado === 'rechazada' && !razon) throw new Error('Indica el motivo del rechazo.');
  return { ...solicitud, decision: estado === 'aceptada' ? { estado, ...(razon ? { comentario: razon } : {}) } : { estado, motivo: razon } };
}

export function reciboAceptado(solicitud: Solicitud, fechaDecision = solicitud.fecha): Recibo | undefined {
  if (solicitud.decision?.estado !== 'aceptada' || solicitud.vinculo?.certificable === false) return;
  const { recibo, fecha } = solicitud;
  const [operador, instructor, jefatura] = recibo.pasos;
  const aceptoOperador = solicitud.vinculo?.para === operador.personaId;
  return { ...recibo, pasos: [
    { ...operador, accion: aceptoOperador ? 'aceptó' : operador.accion, fecha: aceptoOperador ? fechaDecision : fecha }, instructor, jefatura,
  ] };
}
