// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { decidirSolicitud, reciboAceptado, type Solicitud } from './solicitud.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar, completo, siguienteRol, type Persona, type Recibo } from './three-step.ts';

export const errores = {
  edicion: 'Solo puedes editar tu perfil. Vuelve a Mi perfil para actualizar tus datos.',
  perfil: 'Perfil fuera del directorio o no disponible. Vuelve a Descubrir para encontrar perfiles visibles.',
  solicitud: 'Solicitud privada o no disponible. En Solicitudes puedes consultar las tuyas.',
  respuesta: 'Solo la persona destinataria puede responder. Vuelve a tus solicitudes para revisar las que te corresponden.',
  rechazada: 'Solicitud rechazada. Puedes enviar una nueva solicitud si cambió el contexto.',
  repetida: 'La solicitud ya fue respondida. Consulta su estado en Solicitudes.',
  certificado: 'Este certificado pertenece a otra persona. Abre el perfil del titular o vuelve a tus certificaciones.',
  publicacion: 'Falta la autorización para publicar este registro. Revísalo con la persona a quien le toca firmar.',
} as const;

export const camposPerfil = {
  certificaciones: 'Certificaciones declaradas',
  maquinas: 'Máquinas que operas',
  idiomas: 'Idiomas',
  turno: 'Turno',
  disponibilidad: 'Disponibilidad',
  aprender: 'Quiero aprender',
  buscando: 'Estoy buscando',
};
export type DatosPerfil = Record<keyof typeof camposPerfil, string> & { visible: boolean; disponibleDesde?: string };
export const perfilInicial: DatosPerfil = {
  certificaciones: '', maquinas: '', idiomas: 'Español', turno: '', disponibilidad: '', aprender: '', buscando: '', visible: true,
};
export const camposObligatorios = ['idiomas', 'disponibilidad'];

export function errorPerfil(campo: keyof typeof camposPerfil, valor: string) {
  if (camposObligatorios.includes(campo) && !valor.trim()) return 'Completa ' + camposPerfil[campo].toLowerCase() + '.';
  if (valor.trim().length > 120) return 'Usa hasta 120 caracteres.';
}

export function puedeEditarPerfil(actor: string, titular: string) {
  return actor === titular;
}

export function perfilVisible(actor: string, titular: string, visible: boolean) {
  return actor === titular || visible;
}

function partes(solicitud: Solicitud) {
  return solicitud.vinculo ?? {
    de: solicitud.recibo.alumnoId, para: solicitud.recibo.pasos[1].personaId,
  };
}

export function puedeVerSolicitud(actor: string, solicitud: Solicitud) {
  const { de, para } = partes(solicitud);
  return actor === de || actor === para;
}

export function puedeResponder(actor: string, solicitud: Solicitud) {
  return actor === partes(solicitud).para;
}

export function transicionSolicitud(estado: { solicitudes: Solicitud[]; recibos: Recibo[] }, id: string, actor: string,
  respuesta: 'aceptada' | 'rechazada', comentario: string, fecha?: string) {
  const solicitud = estado.solicitudes.find(item => item.recibo.id === id);
  if (!solicitud) throw new Error(errores.solicitud);
  if (!puedeResponder(actor, solicitud)) throw new Error(errores.respuesta);
  if (solicitud.decision?.estado === 'rechazada') throw new Error(errores.rechazada);
  if (solicitud.decision) throw new Error(errores.repetida);
  const respondida = decidirSolicitud(solicitud, respuesta, comentario);
  const recibo = reciboAceptado(respondida, fecha);
  return {
    solicitudes: estado.solicitudes.map(item => item === solicitud ? respondida : item),
    recibos: recibo && !estado.recibos.some(item => item.id === recibo.id) ? [...estado.recibos, recibo] : estado.recibos,
  };
}

export function puedeConsultarRecibo(actor: Persona, recibo: Recibo, titular?: string, directorio = false) {
  if (titular && titular !== recibo.alumnoId) return false;
  if (directorio) return Boolean(titular) && completo(recibo);
  return actor.rol === 'instructor' || (actor.rol === 'jefatura' && Boolean(recibo.pasos[1].fecha)) || actor.id === recibo.alumnoId;
}

export function asociarCertificado(titular: string, recibo: Recibo) {
  if (recibo.alumnoId !== titular) throw new Error(errores.certificado);
  if (!completo(recibo)) throw new Error(errores.publicacion);
  return recibo;
}

export function firmarRegistro(recibo: Recibo, actor: Persona, fecha: string, evaluacionCerrada: boolean, comentario?: string) {
  const paso = recibo.pasos.find(item => !item.fecha);
  if (!paso || paso.personaId !== actor.id || siguienteRol(recibo) !== actor.rol ||
    (actor.rol === 'instructor' && !evaluacionCerrada)) throw new Error(errores.publicacion);
  const firmado = avanzar(recibo, actor.rol, fecha);
  return comentario?.trim() ? { ...firmado, comentarioValidacion: comentario.trim() } : firmado;
}

export type Necesidad = { id: string; autor: string; titulo: string; proposito: string; cerrada?: boolean };
export type Mensaje = {
  id: string; autor: string; destinatario: string; tipo: 'Duda personal' | 'Duda operacional' | 'Desvío';
  texto: string; fecha: string; equipo?: string; area?: Persona['area']; categoria?: string; visto?: boolean; respuesta?: string;
};

export function estadoMensaje(mensaje: Mensaje, paraOperador = false) {
  if (mensaje.tipo === 'Desvío') return mensaje.respuesta ? 'Atendido' : mensaje.visto ? 'Visto' : 'Enviado';
  return mensaje.respuesta ? 'Respondido' : mensaje.visto ? 'Visto' : paraOperador ? 'Enviado' : 'Nuevo';
}

export function puedeVerMensaje(actor: Persona, mensaje: Mensaje) {
  return actor.id === mensaje.autor || actor.id === mensaje.destinatario ||
    (mensaje.tipo === 'Desvío' && actor.rol === 'jefatura');
}

export const tiposAnuncio = ['Cambio', 'Nueva idea', 'Alerta de entrenamiento'] as const;
export type Anuncio = {
  id: string; autor: string; tipo: typeof tiposAnuncio[number]; titulo: string; texto: string; leidoPor: string[];
  audiencia: { tipo: 'Todos' } | { tipo: 'Grupo'; valor: Persona['grupo'] } | { tipo: 'Área'; valor: Persona['area'] };
};

export function recibeAnuncio(persona: Persona, { audiencia }: Anuncio) {
  if (persona.rol !== 'operador') return false;
  if (audiencia.tipo === 'Grupo') return persona.grupo === audiencia.valor;
  if (audiencia.tipo === 'Área') return persona.area === audiencia.valor;
  return true;
}

export const titulosEtapa = ['Teórica', 'Práctica'];
export const camposEtapa = ['Documento', 'Resultado diagnóstico', 'Brechas detectadas', 'Cierre de brechas', 'Resultado final'];
export type Evaluacion = [string[], string[]];
export const evaluacionInicial: Evaluacion = [[], []];

export function etapaCerrada(campos: string[]) {
  return camposEtapa.every((_, i) => Boolean(campos[i]?.trim()));
}

export function guardarPaso(evaluacion: Evaluacion, etapa: number, paso: number, valor: string): Evaluacion {
  const actual = evaluacion[etapa];
  if (!actual || paso < 0 || paso >= camposEtapa.length || paso > actual.length || !valor.trim() ||
    (etapa === 1 && !etapaCerrada(evaluacion[0]))) return evaluacion;
  const siguiente: Evaluacion = [[...evaluacion[0]], [...evaluacion[1]]];
  siguiente[etapa][paso] = valor.trim();
  return siguiente;
}
