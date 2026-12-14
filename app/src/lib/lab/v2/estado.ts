// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar, completo, devolver, siguienteRol } from '../three-step.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { decidirSolicitud } from '../solicitud.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { crearRecibo } from '../minera-fixtures.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { anunciosV2, asignadosV2, areas, brechasV2, calidadV2, cartasV2, cierresV2, desviosV2, etapasV2, evaluacionesInstructorV2, FECHA_MAQUETA, fichasV2, gruposV2, hechosV2, interesesV2, lecturasV2, materialesV2, necesidadesV2, observacionesV2, perfilesV2, personasV2, programasV2, recibosV2, solicitudesV2, vencimientosV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { moverDesvio } from './desvios.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { paraPersona, validarArchivo } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { elegir, estadoNecesidad, mostrarInteres, publicarNecesidad, responderAcuerdo } from './necesidades.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { cerrarSolicitud } from './perfil.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { pasesActuales, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { handicap } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosDe, instructorDe } from './tramite.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoCalidad } from './calidad.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { senalesPara } from './senales.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { puedeAbrir } from './permisos.ts';
import type { Pedido, Persona, Recibo, Rol } from '../three-step';
import type {
  Actor, Anuncio, CampoPerfil, Destino, EstadoDesvio, EstadoMaqueta, Hecho, Material, Mensaje,
  MotivoCierre, Necesidad, Observacion, Programa, TipoHecho, Visibilidad,
} from './tipos';

export const CLAVE_MAQUETA = 'vespi-mineria-v2-1';
type DeRecibo = { reciboId: string };
type Arch = { nombre: string; tipo: string; bytes: number; url: string };
export type Accion = { actor: Actor } & (
  | ({ tipo: 'pedir' } & Omit<Pedido, 'alumnoId'>)
  | ({ tipo: 'responderSolicitud'; decision: 'aceptada' | 'rechazada'; motivo?: string } & DeRecibo)
  | ({ tipo: 'completarPasoEtapa'; etapa: 'teorica' | 'practica'; paso: number } & DeRecibo)
  | ({ tipo: 'cerrarBrecha' | 'certificar' | 'validar' | 'renovar' } & DeRecibo)
  | ({ tipo: 'devolver'; comentario: string } & DeRecibo)
  | ({ tipo: 'registrarCorreccion'; texto: string } & DeRecibo)
  | { tipo: 'publicarMaterial'; titulo: string; destino: Destino; archivo: Arch }
  | { tipo: 'abrirDocumento'; id: string }
  | { tipo: 'confirmarLectura'; id: string }
  | { tipo: 'descartar'; id: string }
  | { tipo: 'reportarDesvio'; texto: string }
  | { tipo: 'moverDesvio'; id: string; estado: EstadoDesvio }
  | { tipo: 'enviarMensaje'; clase: Mensaje['tipo']; texto: string }
  | { tipo: 'responderMensaje'; id: string; texto: string }
  | { tipo: 'publicarAnuncio'; clase: Anuncio['tipo']; texto: string; destino: Destino }
  | { tipo: 'evaluarInstructor'; calificacion: number; anotacion: string }
  | { tipo: 'registrarObservacion'; clase: Observacion['tipo']; texto: string }
  | { tipo: 'enviarCarta'; operadorId: string; texto: string }
  | { tipo: 'incorporarAlumno'; operadorId: string; programa: Programa }
  | { tipo: 'evaluarPersona'; personaId: string; competencias: string; nota: string }
  | ({ tipo: 'cerrarSolicitud'; motivo: MotivoCierre; nota?: string } & DeRecibo)
  | { tipo: 'cambiarVisibilidad'; campo: CampoPerfil; visibilidad: Visibilidad }
  | ({ tipo: 'destacar'; activa: boolean } & DeRecibo)
  | { tipo: 'publicarNecesidad'; datos: Pick<Necesidad, 'titulo' | 'descripcion' | 'tema' | 'destino' | 'vence'> }
  | { tipo: 'mostrarInteres'; id: string; nota: string }
  | { tipo: 'elegir'; id: string; elegidoId: string; que: string; cuando: string; revision: string }
  | { tipo: 'responderAcuerdo'; id: string; respuesta: 'confirmado' | 'rechazado' }
  | { tipo: 'cerrarNecesidad'; id: string; motivo: string }
  | { tipo: 'celebrar' }
  | { tipo: 'elegirAvatar'; valor: string }
  | { tipo: 'responderPrimeraVez'; valor: 'si' | 'no' }
  | { tipo: 'cerrarBienvenida' }
  | { tipo: 'verBienvenida' }
  | { tipo: 'revisarSenal'; senalId: string }
  | ({ tipo: 'revisarCalidad'; resultado: 'revisada' | 'anulada'; motivo?: string } & DeRecibo)
  | ({ tipo: 'registrarDescarga' } & DeRecibo)
  | { tipo: 'verRespuestas' }
  | { tipo: 'reiniciar' }
);

/** Arquetipos de Vespi (public/stickers/arquetipos/, nombres de arquetipos.json) que sirven de imagen de perfil. */
export const ARQUETIPOS = [
  ['coordinador', '01', 'Coordinadora'], ['investigador', '02', 'Investigadora'], ['constructor', '03', 'Constructora'],
  ['qa', '04', 'Revisora'], ['verificador', '05', 'Verificadora'], ['pistas', '06', 'Guía'], ['arquitecto', '07', 'Arquitecta'],
  ['centinela', '08', 'Centinela'], ['traductor', '09', 'Traductora'], ['tesorera', '10', 'Tesorera'], ['conectora', '11', 'Conectora'],
  ['aprendiz', '12', 'Aprendiz'],
] as const;
export const esAvatar = (valor: unknown): boolean => typeof valor === 'string' &&
  (ARQUETIPOS.some(([id]) => id === valor) || (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(valor) && valor.length < 300_000));

const nivelDe = (personaId: string, estado: EstadoMaqueta): number => handicap(personaId, estado).nivel ?? 0;
/** La etapa de partida no se celebra: solo una más alta que la ya celebrada o que la de los datos de partida. */
export function porCelebrar(personaId: string, estado: EstadoMaqueta): boolean {
  return nivelDe(personaId, estado) > (estado.celebradas[personaId] ?? nivelDe(personaId, estadoInicial()));
}

export function estadoInicial(): EstadoMaqueta {
  return structuredClone({
    version: 1, reloj: 0, recibos: recibosV2, solicitudes: solicitudesV2,
    pases: recibosV2.flatMap(r => vencimientosV2[r.id] ? [{ reciboId: r.id, personaId: r.alumnoId, vence: vencimientosV2[r.id] }] : []),
    etapas: etapasV2,
    brechas: brechasV2, lecturas: lecturasV2, materiales: materialesV2, desvios: desviosV2,
    anuncios: anunciosV2, mensajes: [], perfiles: perfilesV2, cierres: cierresV2, necesidades: necesidadesV2,
    intereses: interesesV2, acuerdos: [], correcciones: {}, reemplazos: {}, cartas: cartasV2, fichas: fichasV2,
    evaluacionesInstructor: evaluacionesInstructorV2, observaciones: observacionesV2, evaluacionesJefatura: [], asignados: asignadosV2, aperturas: {}, celebradas: {}, avatares: {},
    hechos: hechosV2, calidad: calidadV2, primeraVez: {}, bienvenidaCerrada: {}, senalesRevisadas: {}, descargas: {},
  });
}

export function rolDesdeURL(valor: string | null): Rol | null {
  return valor === 'operador' || valor === 'instructor' || valor === 'jefatura' ? valor : null;
}

export function buscarCertificado(estado: EstadoMaqueta, id: string): Recibo | null {
  return estado.recibos.find(r => r.id === id && !estado.cierres.some(c => c.reciboId === id)) ?? null;
}

export function pedidoAbierto(estado: EstadoMaqueta, alumnoId: string, programa: Programa, equipo: string) {
  return estado.solicitudes.find(({ recibo, decision }) => recibo.alumnoId === alumnoId && recibo.programa === programa &&
    recibo.equipo === equipo && decision?.estado !== 'rechazada' &&
    !estado.cierres.some(c => c.reciboId === recibo.id) && !estado.recibos.some(r => r.id === recibo.id && completo(r)));
}

function exigir(valor: unknown, error: string): asserts valor {
  if (!valor) throw new Error(error);
}

function texto(valor: string, error: string, maximo = 1000) {
  const limpio = valor.trim();
  exigir(limpio && limpio.length <= maximo, error);
  return limpio;
}

function destinoValido(destino: Destino) {
  return destino?.tipo === 'todos' || (areas.includes(destino?.area) &&
    (destino.tipo === 'area' || (destino.tipo === 'grupo' && gruposV2.includes(destino.grupo))));
}

function reemplazar<T>(lista: T[], elemento: T, coincide: (elemento: T) => boolean): T[] {
  return lista.map(actual => coincide(actual) ? elemento : actual);
}

function permiso(persona: Persona, rol: Rol) {
  exigir(persona.rol === rol, 'Esta acción corresponde a otro rol.');
}

function turnoPersona(recibo: Recibo, persona: Persona, rol: Rol) {
  permiso(persona, rol);
  exigir(recibo.pasos.some(p => p.rol === rol && p.personaId === persona.id), 'Este registro corresponde a otra persona.');
  if (rol === 'jefatura') exigir(personasV2.some(p => p.id === recibo.alumnoId && p.area === persona.area), 'El registro es de otra área.');
}

export function motivoNoPuedeCertificar(estado: EstadoMaqueta, recibo: Recibo): string | null {
  if (siguienteRol(recibo) !== 'instructor') return 'El registro está en otro paso.';
  const etapas = estado.etapas[recibo.id];
  if (etapas?.teorica !== 5 || etapas.practica !== 5) return 'Completa las etapas teórica y práctica.';
  if (estado.brechas[recibo.id]?.cerrada === false) return 'Cierra la brecha antes de certificar.';
  if ((recibo.devoluciones?.length ?? 0) > (estado.correcciones[recibo.id]?.length ?? 0)) return 'Registra la corrección antes de certificar.';
  return null;
}

/** Suma un hecho a la línea de tiempo: cada paso de un trámite queda con su fecha y quién lo hizo. */
function conHecho(estado: EstadoMaqueta, tipo: TipoHecho, ref: string, por: string, fecha: string): Hecho[] {
  return [...estado.hechos, { tipo, ref, por, fecha }];
}

function guardarRecibo(estado: EstadoMaqueta, recibo: Recibo) {
  return reemplazar(estado.recibos, recibo, r => r.id === recibo.id);
}

function crearPedido(estado: EstadoMaqueta, personaId: string, datos: Omit<Pedido, 'alumnoId'>, fecha: string, anterior?: string) {
  exigir(programasV2.includes(datos.programa), 'Elige un programa.');
  const equipo = texto(datos.equipo, 'Indica el equipo.');
  const tema = texto(datos.tema, 'Indica el tema de la evaluación.');
  const abierto = pedidoAbierto(estado, personaId, datos.programa, equipo);
  if (abierto && !anterior) throw new Error('Ya tienes una solicitud abierta para ese programa y equipo.');
  if (abierto) return { reemplazos: { ...estado.reemplazos, [abierto.recibo.id]: anterior! } };
  const numero = String(100 + estado.reloj).padStart(3, '0');
  const nuevo: Recibo = crearRecibo(personaId, { equipo, tema, programa: datos.programa }, numero);
  // La segunda firma es del instructor de esa persona, no de uno fijo.
  const recibo = avanzar({ ...nuevo, pasos: [nuevo.pasos[0], { ...nuevo.pasos[1], personaId: instructorDe(personaId, estado) }, nuevo.pasos[2]] }, 'operador', fecha);
  return {
    solicitudes: [...estado.solicitudes, { recibo, fecha }],
    recibos: [...estado.recibos, recibo],
    hechos: conHecho(estado, 'pedida', recibo.id, personaId, fecha),
    ...(anterior && { reemplazos: { ...estado.reemplazos, [recibo.id]: anterior } }),
  };
}

function aplicar(estado: EstadoMaqueta, accion: Accion, persona: Persona, fecha: string): Partial<EstadoMaqueta> {
  const id = persona.id;
  switch (accion.tipo) {
    case 'pedir':
      permiso(persona, 'operador');
      return crearPedido(estado, id, accion, fecha);
    case 'renovar': {
      permiso(persona, 'operador');
      const anterior = buscarCertificado(estado, accion.reciboId);
      const pase = pasesActuales(estado).find(p => p.reciboId === accion.reciboId && p.personaId === id);
      exigir(anterior && pase && vigencia(pase.vence, fecha).estado !== 'vigente', 'Esta autorización no está para renovar.');
      return crearPedido(estado, id, anterior, fecha, anterior.id);
    }
    case 'responderSolicitud': {
      const solicitud = estado.solicitudes.find(s => s.recibo.id === accion.reciboId);
      exigir(solicitud && buscarCertificado(estado, accion.reciboId), 'La solicitud ya no está disponible.');
      turnoPersona(solicitud.recibo, persona, 'instructor');
      exigir(accion.decision === 'aceptada' || accion.decision === 'rechazada', 'Elige una respuesta.');
      const decision = decidirSolicitud(solicitud, accion.decision, accion.motivo);
      return {
        solicitudes: reemplazar(estado.solicitudes, decision, s => s.recibo.id === accion.reciboId),
        hechos: conHecho(estado, accion.decision, accion.reciboId, id, fecha),
      };
    }
    case 'completarPasoEtapa':
    case 'cerrarBrecha':
    case 'registrarCorreccion':
    case 'certificar': {
      const recibo = buscarCertificado(estado, accion.reciboId);
      exigir(recibo && siguienteRol(recibo) === 'instructor', 'El registro está en otro paso.');
      turnoPersona(recibo, persona, 'instructor');
      exigir(estado.solicitudes.some(s => s.recibo.id === recibo.id && s.decision?.estado === 'aceptada'), 'Acepta la solicitud primero.');
      const progreso = estado.etapas[recibo.id] ?? { teorica: 0, practica: 0 };
      if (accion.tipo === 'completarPasoEtapa') {
        const { etapa, paso } = accion;
        exigir((etapa === 'teorica' || etapa === 'practica') && paso === progreso[etapa] + 1 && paso <= 5 &&
          (etapa === 'teorica' || progreso.teorica === 5), 'Completa el paso anterior primero.');
        return {
          etapas: { ...estado.etapas, [recibo.id]: { ...progreso, [etapa]: paso } },
          // La etapa queda registrada, con su fecha, cuando se completa su último paso.
          ...(paso === 5 && { hechos: conHecho(estado, etapa, recibo.id, id, fecha) }),
        };
      }
      if (accion.tipo === 'cerrarBrecha') {
        const brecha = estado.brechas[recibo.id];
        exigir(brecha && !brecha.cerrada, 'El registro no tiene una brecha abierta.');
        return { brechas: { ...estado.brechas, [recibo.id]: { ...brecha, cerrada: true } } };
      }
      if (accion.tipo === 'registrarCorreccion') {
        const correcciones = estado.correcciones[recibo.id] ?? [];
        exigir((recibo.devoluciones?.length ?? 0) > correcciones.length, 'El registro no tiene una corrección pendiente.');
        return { correcciones: { ...estado.correcciones, [recibo.id]: [...correcciones, texto(accion.texto, 'Escribe la corrección.')] } };
      }
      const impedimento = motivoNoPuedeCertificar(estado, recibo);
      exigir(!impedimento, impedimento ?? '');
      return { recibos: guardarRecibo(estado, avanzar(recibo, 'instructor', fecha)), hechos: conHecho(estado, 'certificada', recibo.id, id, fecha) };
    }
    case 'validar':
    case 'devolver': {
      const recibo = buscarCertificado(estado, accion.reciboId);
      exigir(recibo && siguienteRol(recibo) === 'jefatura', 'El registro ya no está esperando validación.');
      turnoPersona(recibo, persona, 'jefatura');
      if (accion.tipo === 'devolver') return { recibos: guardarRecibo(estado, devolver(recibo, accion.comentario, fecha)), hechos: conHecho(estado, 'devuelta', recibo.id, id, fecha) };
      const vence = new Date(fecha);
      const mes = vence.getUTCMonth();
      vence.setUTCFullYear(vence.getUTCFullYear() + 1);
      if (vence.getUTCMonth() !== mes) vence.setUTCDate(0);
      return {
        recibos: guardarRecibo(estado, avanzar(recibo, 'jefatura', fecha)),
        pases: [...estado.pases, { personaId: recibo.alumnoId, reciboId: recibo.id, vence: vence.toISOString().slice(0, 10) }],
        // «Lo que firmas será revisado», y ocurre: toda certificación validada entra a revisión de calidad.
        calidad: { ...estado.calidad, [recibo.id]: { estado: 'en-revision' } },
        hechos: conHecho(estado, 'validada', recibo.id, id, fecha),
      };
    }
    case 'revisarCalidad': {
      permiso(persona, 'jefatura');
      const recibo = estado.recibos.find(r => r.id === accion.reciboId);
      exigir(recibo && estadoCalidad(recibo.id, estado) === 'en-revision', 'Este certificado no está en revisión de calidad.');
      exigir(personasV2.some(p => p.id === recibo.alumnoId && p.area === persona.area), 'El registro es de otra área.');
      exigir(accion.resultado === 'revisada' || accion.resultado === 'anulada', 'Elige el resultado de la revisión.');
      const motivo = accion.resultado === 'anulada' ? texto(accion.motivo ?? '', 'Escribe el motivo.', 400) : undefined;
      // Una autorización anulada deja de estar destacada en el perfil de la persona.
      const perfilAlumno = accion.resultado === 'anulada' ? estado.perfiles.find(p => p.personaId === recibo.alumnoId && p.destacadas.includes(recibo.id)) : undefined;
      return {
        calidad: { ...estado.calidad, [recibo.id]: { estado: accion.resultado, por: id, fecha, ...(motivo && { motivo }) } },
        hechos: conHecho(estado, accion.resultado, recibo.id, id, fecha),
        ...(perfilAlumno && { perfiles: reemplazar(estado.perfiles, { ...perfilAlumno, destacadas: perfilAlumno.destacadas.filter(d => d !== recibo.id) }, p => p.personaId === perfilAlumno.personaId) }),
      };
    }
    case 'responderPrimeraVez':
      exigir(!estado.primeraVez[id], 'Ya respondiste esta pregunta.');
      exigir(accion.valor === 'si' || accion.valor === 'no', 'Elige una respuesta.');
      return { primeraVez: { ...estado.primeraVez, [id]: accion.valor } };
    case 'cerrarBienvenida':
      return estado.bienvenidaCerrada[id] ? {} : { bienvenidaCerrada: { ...estado.bienvenidaCerrada, [id]: true } };
    case 'verBienvenida': {
      // El tutorial se puede volver a ver cuando la persona quiera.
      const cerradas = { ...estado.bienvenidaCerrada };
      delete cerradas[id];
      return { primeraVez: { ...estado.primeraVez, [id]: 'si' }, bienvenidaCerrada: cerradas };
    }
    case 'revisarSenal': {
      // Solo se revisa una señal propia y todavía a la vista. Lo que una persona revisa no se lo oculta a otra.
      // Con el mismo «hoy» que usa la pantalla, para que lo que se ve sea lo que se puede revisar.
      exigir(senalesPara(id, estado, FECHA_MAQUETA).some((s: { id: string }) => s.id === accion.senalId), 'Esa señal ya no está disponible.');
      return { senalesRevisadas: { ...estado.senalesRevisadas, [`${id}|${accion.senalId}`]: fecha } };
    }
    case 'registrarDescarga': {
      exigir(puedeAbrir(personaActor(persona), 'certificado', accion.reciboId, estado), 'No tienes acceso a este registro.');
      const propias = estado.descargas[id] ?? [];
      return propias.includes(accion.reciboId) ? {} : { descargas: { ...estado.descargas, [id]: [...propias, accion.reciboId] } };
    }
    case 'cerrarSolicitud': {
      const recibo = buscarCertificado(estado, accion.reciboId);
      exigir(recibo && estado.solicitudes.some(s => s.recibo.id === recibo.id && s.decision?.estado !== 'rechazada'), 'La solicitud ya no está disponible.');
      return {
        cierres: [...estado.cierres, cerrarSolicitud(recibo, personaActor(persona), accion.motivo, fecha, accion.nota)],
        hechos: conHecho(estado, 'cerrada', recibo.id, id, fecha),
      };
    }
    case 'publicarMaterial': {
      permiso(persona, 'instructor');
      exigir(destinoValido(accion.destino), 'Elige a quién enviar el documento.');
      const { nombre, tipo, bytes, url } = accion.archivo;
      const validado = validarArchivo(nombre, tipo, bytes);
      exigir(validado.ok, validado.ok ? '' : validado.error);
      exigir(url.startsWith('blob:'), 'Abre un archivo de tu equipo.');
      const titulo = texto(accion.titulo, 'Escribe el título del documento.');
      const doc: Material = {
        id: `documento-${estado.reloj}`, titulo, formatos: { [validado.formato]: url },
        subido: { nombre, bytes, formato: validado.formato }, destino: accion.destino, publicadoEn: fecha, autorId: id,
      };
      return { materiales: [...estado.materiales, doc] };
    }
    case 'elegirAvatar': {
      exigir(esAvatar(accion.valor), 'Elige una imagen de la lista o sube una foto JPG, PNG o WebP.');
      return { avatares: { ...estado.avatares, [id]: accion.valor } };
    }
    case 'celebrar': {
      permiso(persona, 'operador');
      exigir(porCelebrar(id, estado), 'No hay un programa nuevo que celebrar.');
      return { celebradas: { ...estado.celebradas, [id]: nivelDe(id, estado) } };
    }
    case 'abrirDocumento': {
      permiso(persona, 'operador');
      const documento = estado.materiales.find(m => m.id === accion.id);
      exigir(documento && paraPersona(documento.destino, persona), 'Este documento no corresponde a tu grupo.');
      const abiertos = estado.aperturas[accion.id] ?? [];
      return abiertos.includes(id) ? {} : { aperturas: { ...estado.aperturas, [accion.id]: [...abiertos, id] } };
    }
    case 'confirmarLectura': {
      permiso(persona, 'operador');
      const documento = estado.materiales.find(m => m.id === accion.id) ?? estado.anuncios.find(a => a.id === accion.id);
      exigir(documento && paraPersona(documento.destino, persona), 'Este documento no corresponde a tu grupo.');
      const lecturas = estado.lecturas[accion.id] ?? [];
      exigir(!lecturas.includes(id), 'Tu lectura ya está confirmada.');
      // Un documento se confirma después de abrirlo; un anuncio se lee en la misma pantalla.
      exigir(!estado.materiales.some(m => m.id === accion.id) || estado.aperturas[accion.id]?.includes(id), 'Abre el documento antes de confirmar la lectura.');
      return { lecturas: { ...estado.lecturas, [accion.id]: [...lecturas, id] }, hechos: conHecho(estado, 'lectura', accion.id, id, fecha) };
    }
    case 'reportarDesvio':
      permiso(persona, 'operador');
      return { desvios: [...estado.desvios, { id: `desvio-visita-${estado.reloj}`, operadorId: id, texto: texto(accion.texto, 'Describe el desvío.'), estado: 'recibido', fecha }] };
    case 'moverDesvio': {
      permiso(persona, 'instructor');
      const desvio = estado.desvios.find(d => d.id === accion.id);
      exigir(desvio, 'El reporte no está disponible.');
      exigir(alumnosDe(id, estado).some((p: Persona) => p.id === desvio.operadorId), 'Ese reporte no es de tu grupo.');
      return { desvios: reemplazar(estado.desvios, moverDesvio(desvio, accion.estado), d => d.id === desvio.id) };
    }
    case 'enviarMensaje':
      permiso(persona, 'operador');
      exigir(accion.clase === 'duda personal' || accion.clase === 'duda operacional', 'Elige el tipo de mensaje.');
      return { mensajes: [...estado.mensajes, { id: `mensaje-${estado.reloj}`, de: id, para: instructorDe(id, estado), tipo: accion.clase, texto: texto(accion.texto, 'Escribe tu mensaje.'), fecha }] };
    case 'verRespuestas':
      permiso(persona, 'operador');
      return estado.mensajes.some(m => m.de === id && m.respuesta && !m.vista)
        ? { mensajes: estado.mensajes.map(m => m.de === id && m.respuesta ? { ...m, vista: true } : m) } : {};
    case 'responderMensaje': {
      permiso(persona, 'instructor');
      const mensaje = estado.mensajes.find(m => m.id === accion.id && m.para === id);
      exigir(mensaje && !mensaje.respuesta, 'El mensaje ya no espera respuesta.');
      return { mensajes: reemplazar(estado.mensajes, { ...mensaje, respuesta: texto(accion.texto, 'Escribe tu respuesta.') }, m => m.id === mensaje.id) };
    }
    case 'publicarAnuncio': {
      exigir(persona.rol === 'jefatura' || persona.rol === 'instructor', 'Este rol no puede publicar anuncios.');
      exigir(destinoValido(accion.destino), 'Elige a quién enviar el anuncio.');
      exigir(accion.clase === 'General' || accion.clase === 'Seguridad', 'Elige el tipo de anuncio.');
      return { anuncios: [...estado.anuncios, { id: `anuncio-${estado.reloj}`, tipo: accion.clase, texto: texto(accion.texto, 'Escribe el anuncio.'), destino: accion.destino, fecha }] };
    }
    case 'evaluarInstructor': {
      permiso(persona, 'operador');
      const { calificacion } = accion;
      exigir(calificacion >= 1 && calificacion <= 7 && Number.isInteger(calificacion * 10), 'Escribe una calificación de 1,0 a 7,0.');
      const anotacion = texto(accion.anotacion, 'Escribe tu anotación.');
      return { evaluacionesInstructor: [
        ...estado.evaluacionesInstructor.filter(e => e.operadorId !== id || e.instructorId !== instructorDe(id, estado)),
        { operadorId: id, instructorId: instructorDe(id, estado), calificacion, anotacion, fecha },
      ] };
    }
    case 'registrarObservacion':
      permiso(persona, 'instructor');
      exigir(['Cambios', 'Nuevas ideas', 'Alerta de entrenamiento'].includes(accion.clase), 'Elige el tipo de observación.');
      return { observaciones: [...estado.observaciones, { id: `observacion-visita-${estado.reloj}`, instructorId: id, tipo: accion.clase, texto: texto(accion.texto, 'Escribe la observación.'), fecha }] };
    case 'enviarCarta':
      exigir(persona.rol === 'instructor' || persona.rol === 'jefatura', 'Esta acción corresponde al instructor o la jefatura.');
      exigir(personasV2.some(p => p.id === accion.operadorId && p.rol === 'operador' &&
        (persona.rol === 'instructor' ? instructorDe(p.id, estado) === id : p.area === persona.area)), 'Elige a un operador.');
      return { cartas: [...estado.cartas, { id: `carta-visita-${estado.reloj}`, de: id, para: accion.operadorId, texto: texto(accion.texto, 'Escribe una carta de hasta 280 caracteres.', 280), fecha }] };
    case 'incorporarAlumno':
      permiso(persona, 'instructor');
      exigir(personasV2.some(p => p.id === accion.operadorId && p.rol === 'operador') && !estado.asignados[accion.operadorId], 'La persona ya está incorporada o no está disponible.');
      exigir(programasV2.includes(accion.programa), 'Elige un programa.');
      return { asignados: { ...estado.asignados, [accion.operadorId]: { programa: accion.programa, instructorId: id } } };
    case 'evaluarPersona': {
      permiso(persona, 'jefatura');
      exigir(accion.personaId !== id && personasV2.some(p => p.id === accion.personaId && p.area === persona.area), 'La persona no pertenece a tu área.');
      const competencias = texto(accion.competencias, 'Escribe las competencias.');
      const nota = texto(accion.nota, 'Escribe la nota de evaluación.');
      return { evaluacionesJefatura: [...estado.evaluacionesJefatura, { personaId: accion.personaId, jefaturaId: id, competencias, nota, fecha }] };
    }
    case 'cambiarVisibilidad':
    case 'destacar': {
      const perfil = estado.perfiles.find(p => p.personaId === id);
      exigir(perfil, 'La ficha no está disponible.');
      if (accion.tipo === 'cambiarVisibilidad') {
        exigir(Object.hasOwn(perfil.visibilidad, accion.campo) && ['area', 'privado'].includes(accion.visibilidad), 'Elige una visibilidad válida.');
        return { perfiles: reemplazar(estado.perfiles, { ...perfil, visibilidad: { ...perfil.visibilidad, [accion.campo]: accion.visibilidad } }, p => p.personaId === id) };
      }
      exigir(pasesActuales(estado).some((p: { personaId: string; reciboId: string }) => p.personaId === id && p.reciboId === accion.reciboId) || !accion.activa,
        'Solo puedes destacar una autorización propia y vigente.');
      const destacadas = perfil.destacadas.filter(destacada => destacada !== accion.reciboId);
      if (accion.activa) destacadas.push(accion.reciboId);
      return { perfiles: reemplazar(estado.perfiles, { ...perfil, destacadas }, p => p.personaId === id) };
    }
    case 'publicarNecesidad':
      exigir(destinoValido(accion.datos.destino), 'Elige para quién es visible.');
      texto(accion.datos.descripcion, 'Escribe una descripción.');
      texto(accion.datos.tema, 'Escribe el equipo o tema.');
      return { necesidades: [...estado.necesidades, publicarNecesidad(accion.datos, id, fecha)] };
    case 'mostrarInteres':
    case 'descartar':
    case 'elegir':
    case 'responderAcuerdo':
    case 'cerrarNecesidad':
      return atenderNecesidad(estado, accion, persona, fecha);
    default:
      throw new Error('La acción no está disponible.');
  }
}

function personaActor(persona: Persona): Actor {
  return { rol: persona.rol, personaId: persona.id };
}

type AccionNecesidad = Extract<Accion, { tipo: 'mostrarInteres' | 'descartar' | 'elegir' | 'responderAcuerdo' | 'cerrarNecesidad' }>;

function atenderNecesidad(estado: EstadoMaqueta, accion: AccionNecesidad, persona: Persona, fecha: string): Partial<EstadoMaqueta> {
  const id = persona.id;
  const original = estado.necesidades.find(n => n.id === accion.id);
  exigir(original && (original.duenoId === id || paraPersona(original.destino, persona)), 'La necesidad no está disponible.');
  let { intereses, acuerdos } = estado;
  let necesidad = { ...original, estado: estadoNecesidad(original, intereses, acuerdos, fecha) };
  const enEspera = acuerdos.find(a => a.necesidadId === necesidad.id && a.estado === 'por confirmar');
  switch (accion.tipo) {
    case 'mostrarInteres':
      exigir(!enEspera, 'Ya hay un acuerdo en revisión.');
      intereses = [...intereses, mostrarInteres(necesidad, id, accion.nota, fecha, intereses)];
      break;
    case 'descartar':
      exigir(id !== necesidad.duenoId && !enEspera && ['abierta', 'con interesados'].includes(necesidad.estado), 'Ya no puedes descartar esta necesidad.');
      intereses = [...intereses.filter(i => i.necesidadId !== necesidad.id || i.personaId !== id), { necesidadId: necesidad.id, personaId: id, nota: '', fecha, descartado: true }];
      break;
    case 'elegir': {
      exigir(!enEspera && !acuerdos.some(a => a.necesidadId === necesidad.id && a.elegidoId === accion.elegidoId && a.estado === 'rechazado'), 'Elige a una persona disponible.');
      const interes = intereses.find(i => i.necesidadId === necesidad.id && i.personaId === accion.elegidoId);
      exigir(interes, 'Selecciona a una persona interesada.');
      acuerdos = [...acuerdos, elegir(necesidad, interes, accion, id, fecha)];
      break;
    }
    case 'responderAcuerdo':
      exigir(enEspera && necesidad.estado !== 'vencida' && necesidad.estado !== 'cerrada', 'Este acuerdo ya no espera respuesta.');
      acuerdos = reemplazar(acuerdos, responderAcuerdo(enEspera, id, accion.respuesta), a => a === enEspera);
      break;
    case 'cerrarNecesidad':
      exigir(necesidad.duenoId === id && necesidad.estado !== 'cerrada' && necesidad.estado !== 'vencida', 'No puedes cerrar esta necesidad.');
      necesidad = { ...necesidad, estado: 'cerrada', motivoCierre: texto(accion.motivo, 'Escribe el motivo de cierre.') };
      if (enEspera) acuerdos = acuerdos.filter(a => a !== enEspera);
      break;
  }
  necesidad.estado = estadoNecesidad(necesidad, intereses, acuerdos, fecha);
  return { intereses, acuerdos, necesidades: reemplazar(estado.necesidades, necesidad, n => n.id === necesidad.id) };
}

export function reducir(estado: EstadoMaqueta, accion: Accion): { estado: EstadoMaqueta; error: string | null } {
  try {
    const persona = personasV2.find(p => p.id === accion.actor.personaId && p.rol === accion.actor.rol);
    exigir(persona, 'Espera a que se active tu rol.');
    if (accion.tipo === 'reiniciar') return { estado: estadoInicial(), error: null };
    const fecha = new Date(Date.parse(FECHA_MAQUETA) + estado.reloj * 60_000).toISOString();
    return { estado: { ...estado, ...aplicar(estado, accion, persona, fecha), reloj: estado.reloj + 1 }, error: null };
  } catch (error) {
    return { estado, error: error instanceof Error ? error.message : 'La acción no está disponible.' };
  }
}

export function serializar(estado: EstadoMaqueta): string {
  const efimeros = new Set(estado.materiales.filter(m => m.subido).map(m => m.id));
  return JSON.stringify({
    ...estado,
    materiales: estado.materiales.filter(m => !efimeros.has(m.id)),
    lecturas: Object.fromEntries(Object.entries(estado.lecturas).filter(([id]) => !efimeros.has(id))),
    aperturas: Object.fromEntries(Object.entries(estado.aperturas).filter(([id]) => !efimeros.has(id))),
  });
}

type Validador = (valor: unknown) => boolean;
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto: Validador = v => typeof v === 'string';
const esFecha: Validador = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const esNumero: Validador = v => typeof v === 'number' && Number.isFinite(v);
const esBooleano: Validador = v => typeof v === 'boolean';
const unoDe = (...valores: readonly unknown[]): Validador => v => valores.includes(v);
const opcional = (validar: Validador): Validador => v => v === undefined || validar(v);
const lista = (validar: Validador): Validador => v => Array.isArray(v) && v.every(validar);
const mapa = (validar: Validador): Validador => v => esObjeto(v) && Object.values(v).every(validar);
const campos = (esquema: Record<string, Validador>): Validador => v => esObjeto(v) &&
  Object.entries(esquema).every(([clave, validar]) => validar(Object.hasOwn(v, clave) ? v[clave] : undefined));

const programa = unoDe(...programasV2);
const rol = unoDe('operador', 'instructor', 'jefatura');
const destino = (v: unknown) => esObjeto(v) && destinoValido(v as Destino);
const firma = campos({ rol, personaId: esTexto, accion: unoDe('pidió', 'aceptó', 'certificó', 'validó'), fecha: opcional(esFecha) });
const recibo = campos({
  id: esTexto, numero: esTexto, programa, tema: esTexto, equipo: esTexto, alumnoId: esTexto,
  comentarioValidacion: opcional(esTexto),
  pasos: v => Array.isArray(v) && v.length === 3 && v.every(firma) &&
    v[0].rol === 'operador' && v[1].rol === 'instructor' && v[2].rol === 'jefatura',
  devoluciones: opcional(lista(campos({ fecha: esFecha, comentario: esTexto, firmaAnterior: esFecha }))),
});
const motivoCierre = unoDe('No se presentó', 'Se reprogramó', 'Otro');
const visibilidad = unoDe('area', 'privado');
const esquema: Record<keyof EstadoMaqueta, Validador> = {
  version: unoDe(1),
  reloj: v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 100_000_000,
  recibos: lista(recibo),
  solicitudes: lista(campos({
    recibo, fecha: esFecha,
    decision: opcional(v => esObjeto(v) && (v.estado === 'aceptada' && opcional(esTexto)(v.comentario) || v.estado === 'rechazada' && esTexto(v.motivo))),
  })),
  pases: lista(campos({ personaId: esTexto, reciboId: esTexto, vence: esFecha })),
  etapas: mapa(campos({ teorica: unoDe(0, 1, 2, 3, 4, 5), practica: unoDe(0, 1, 2, 3, 4, 5) })),
  brechas: mapa(campos({ texto: esTexto, cerrada: esBooleano, clave: opcional(unoDe('frenado', 'radio', 'reversa', 'carguio', 'senaletica', 'inspeccion')) })),
  lecturas: mapa(lista(esTexto)),
  materiales: lista(campos({
    id: esTexto, titulo: esTexto, formatos: campos({ pdf: opcional(esTexto), docx: opcional(esTexto), vistaPrevia: opcional(esTexto) }),
    destino, publicadoEn: esFecha, autorId: esTexto, subido: unoDe(undefined),
  })),
  desvios: lista(campos({ id: esTexto, operadorId: esTexto, texto: esTexto, estado: unoDe('recibido', 'en revisión', 'cerrado'), fecha: esFecha })),
  anuncios: lista(campos({ id: esTexto, tipo: unoDe('General', 'Seguridad'), texto: esTexto, destino, fecha: esFecha })),
  mensajes: lista(campos({ id: esTexto, de: esTexto, para: esTexto, tipo: unoDe('duda personal', 'duda operacional'), texto: esTexto, fecha: esFecha, respuesta: opcional(esTexto) })),
  perfiles: lista(campos({
    personaId: esTexto, destacadas: lista(esTexto),
    visibilidad: campos(Object.fromEntries(Object.keys(perfilesV2[0].visibilidad).map(clave => [clave, visibilidad]))),
  })),
  cierres: lista(campos({ reciboId: esTexto, motivo: motivoCierre, nota: opcional(esTexto), fecha: esFecha })),
  necesidades: lista(campos({
    id: esTexto, duenoId: esTexto, titulo: esTexto, descripcion: esTexto, tema: esTexto, destino,
    vence: esFecha, estado: unoDe('abierta', 'con interesados', 'acordada', 'cerrada', 'vencida'), publicadaEn: esFecha, motivoCierre: opcional(esTexto),
  })),
  intereses: lista(campos({ necesidadId: esTexto, personaId: esTexto, nota: esTexto, fecha: esFecha, descartado: opcional(esBooleano) })),
  acuerdos: lista(campos({ necesidadId: esTexto, elegidoId: esTexto, que: esTexto, cuando: esTexto, revision: esTexto, fecha: esFecha, estado: unoDe('por confirmar', 'confirmado', 'rechazado') })),
  correcciones: mapa(lista(esTexto)),
  reemplazos: mapa(esTexto),
  cartas: lista(campos({ id: esTexto, de: esTexto, para: esTexto, texto: esTexto, fecha: esFecha })),
  fichas: lista(campos({
    personaId: esTexto, domicilio: esTexto, historia: esTexto, estudios: lista(esTexto),
    cv: lista(campos({ periodo: esTexto, cargo: esTexto })), documentos: lista(campos({ titulo: esTexto, vence: opcional(esFecha) })),
  })),
  evaluacionesInstructor: lista(campos({ operadorId: esTexto, instructorId: esTexto, calificacion: esNumero, anotacion: esTexto, fecha: esFecha })),
  observaciones: lista(campos({ id: esTexto, instructorId: esTexto, tipo: unoDe('Cambios', 'Nuevas ideas', 'Alerta de entrenamiento'), texto: esTexto, fecha: esFecha })),
  evaluacionesJefatura: lista(campos({ personaId: esTexto, jefaturaId: esTexto, competencias: esTexto, nota: esTexto, fecha: esFecha })),
  asignados: mapa(campos({ programa, instructorId: opcional(esTexto) })),
  aperturas: mapa(lista(esTexto)),
  celebradas: mapa(unoDe(0, 1, 2, 3, 4)),
  avatares: mapa(esAvatar),
  hechos: lista(campos({
    tipo: unoDe('pedida', 'aceptada', 'rechazada', 'teorica', 'practica', 'certificada', 'devuelta', 'validada', 'revisada', 'anulada', 'cerrada', 'lectura'),
    ref: esTexto, por: esTexto, fecha: esFecha,
  })),
  calidad: mapa(campos({ estado: unoDe('en-revision', 'revisada', 'anulada'), por: opcional(esTexto), fecha: opcional(esFecha), motivo: opcional(esTexto) })),
  primeraVez: mapa(unoDe('si', 'no')),
  bienvenidaCerrada: mapa(unoDe(true)),
  senalesRevisadas: mapa(esFecha),
  descargas: mapa(lista(esTexto)),
};
const esquemaEstado = campos(esquema);

// Campos que versiones anteriores de la app no guardaban. Una sesión sin ellos se conserva y los recibe vacíos
// Exigirlos descartaba firmas, solicitudes y perfiles válidos al recargar.
// Los hechos y la revisión de calidad de partida se reconstruyen desde los datos; lo demás empieza vacío.
const camposNuevos = (): Pick<EstadoMaqueta, 'celebradas' | 'avatares' | 'aperturas' | 'hechos' | 'calidad' | 'primeraVez' | 'bienvenidaCerrada' | 'senalesRevisadas' | 'descargas'> =>
  structuredClone({ celebradas: {}, avatares: {}, aperturas: {}, hechos: hechosV2, calidad: calidadV2, primeraVez: {}, bienvenidaCerrada: {}, senalesRevisadas: {}, descargas: {} });
const migrar = (datos: unknown): unknown => esObjeto(datos) ? { ...camposNuevos(), ...datos } : datos;

/** Lo que el esquema no ve: cada pase tiene su recibo, cada lectura su documento y las firmas van en orden. */
function coherente(estado: EstadoMaqueta): boolean {
  const recibos = new Set(estado.recibos.map(r => r.id));
  // Una lectura es de un documento o de un anuncio de seguridad.
  const documentos = new Set([...estado.materiales.map(m => m.id), ...estado.anuncios.map(a => a.id)]);
  return estado.pases.every(p => recibos.has(p.reciboId)) &&
    Object.keys(estado.lecturas).every(id => documentos.has(id)) &&
    estado.recibos.every(r => (!r.pasos[2].fecha || !!r.pasos[1].fecha) && (!r.pasos[1].fecha || !!r.pasos[0].fecha));
}

export function restaurar(guardado: string | null): EstadoMaqueta {
  try {
    const datos: unknown = migrar(guardado === null ? null : JSON.parse(guardado));
    if (esquemaEstado(datos) && coherente(datos as EstadoMaqueta)) return datos as EstadoMaqueta;
  } catch {
    // Una sesión ilegible se abre con los datos de partida.
  }
  return estadoInicial();
}
