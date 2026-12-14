// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, gruposV2, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { siguienteRol } from '../three-step.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { habilidades } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { lectura, paraPersona, pendienteParaJefatura } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosDe } from './tramite.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { senalesPara } from './senales.ts';
import type { Persona, Recibo, Rol } from '../three-step';
import type { EstadoMaqueta, EvaluacionInstructor, MotivoCierre, PaseV2 } from './tipos';

const DIA = 86_400_000;
export function vigencia(vence: string, hoy: string): { estado: 'vigente' | 'por vencer' | 'vencido'; dias: number } {
  const dias = (Date.parse(vence.slice(0, 10)) - Date.parse(hoy.slice(0, 10))) / DIA;
  return { estado: dias < 0 ? 'vencido' : dias <= 30 ? 'por vencer' : 'vigente', dias };
}

export function personalAlDia(personas: Persona[], pases: PaseV2[], hoy: string) {
  let total = 0;
  let alDia = 0;
  let sinAutorizacion = 0;
  for (const persona of personas.filter(p => p.rol === 'operador')) {
    const autorizaciones = pases.filter(p => p.personaId === persona.id);
    if (!autorizaciones.length) { sinAutorizacion++; continue; }
    total++;
    if (autorizaciones.every(p => vigencia(p.vence, hoy).estado !== 'vencido')) alDia++;
  }
  return { porcentaje: total ? Math.round(100 * alDia / total) : null, alDia, total, sinAutorizacion };
}

export function pasesActuales(estado: EstadoMaqueta) {
  const anteriores = new Set(Object.entries(estado.reemplazos)
    .filter(([nuevo]) => estado.pases.some(p => p.reciboId === nuevo))
    .map(([, anterior]) => anterior));
  // Una certificación anulada en la revisión de calidad deja de dar autorización.
  const validas = estado.pases.filter(p => !anteriores.has(p.reciboId) && estado.calidad[p.reciboId]?.estado !== 'anulada');
  // Una persona tiene una sola autorización vigente por equipo: la de su certificado más reciente. Dos del mismo
  // equipo con vencimientos distintos se contradecían en Autorizaciones.
  const recibo = (id: string) => estado.recibos.find(r => r.id === id);
  const orden = (id: string) => (recibo(id)?.pasos[2].fecha ?? '') + '·' + (recibo(id)?.numero ?? '');
  return validas.filter(p => !validas.some(otro => otro !== p && otro.personaId === p.personaId &&
    recibo(otro.reciboId)?.equipo === recibo(p.reciboId)?.equipo && orden(otro.reciboId) > orden(p.reciboId)));
}

export function operadoresDe(area: Persona['area']) {
  return personasV2.filter(p => p.rol === 'operador' && p.area === area);
}

function sinCerrar(estado: EstadoMaqueta, recibo: Recibo) {
  return !estado.cierres.some(c => c.reciboId === recibo.id);
}

/** La cifra del área, con un solo denominador en toda la app: todas sus personas. Quien no tiene ninguna
 * autorización no está al día; «por vencer» cuenta como al día. */
export function cifraArea(estado: EstadoMaqueta, area: Persona['area'], hoy: string): { alDia: number; total: number; porcentaje: number | null } {
  const personas: Persona[] = operadoresDe(area);
  const pases = pasesActuales(estado);
  const alDia = personas.filter(persona => {
    const propios = pases.filter(p => p.personaId === persona.id);
    return propios.length > 0 && propios.every(p => vigencia(p.vence, hoy).estado !== 'vencido');
  }).length;
  return { alDia, total: personas.length, porcentaje: personas.length ? Math.round(100 * alDia / personas.length) : null };
}

/** Alumnos de un instructor a los que les falta algo: confirmar una lectura suya o renovar una autorización. */
export function alumnosConPendiente(estado: EstadoMaqueta, instructorId: string): string[] {
  const documentos = estado.materiales.filter(m => m.autorId === instructorId);
  return (alumnosDe(instructorId, estado) as Persona[]).filter(p => (
    documentos.some(m => paraPersona(m.destino, p) && !estado.lecturas[m.id]?.includes(p.id)) ||
    pasesActuales(estado).some(pase => pase.personaId === p.id && vigencia(pase.vence, FECHA_MAQUETA).estado !== 'vigente')
  )).map(p => p.id);
}

export function pendientes(estado: EstadoMaqueta, rol: Rol, personaId: string) {
  const filas: { clave: string; texto: string; cantidad: number; destino: string; estado?: 'Por vencer' | 'Vencida'; quienes?: string[] }[] = [];
  const persona = personasV2.find(p => p.id === personaId);
  const recibos = estado.recibos.filter(r => sinCerrar(estado, r));
  function contar(clave: string, texto: string, cantidad: number, destino: string, quienes?: string[]) {
    if (cantidad || clave === 'por-validar') filas.push({ clave, texto, cantidad, destino, ...(quienes?.length ? { quienes } : {}) });
  }
  if (rol === 'operador' && persona) {
    for (const doc of estado.materiales.filter(m => paraPersona(m.destino, persona) && !estado.lecturas[m.id]?.includes(personaId))) {
      contar(doc.id, doc.titulo, 1, `documento:${doc.id}`);
    }
    for (const pase of pasesActuales(estado).filter(p => p.personaId === personaId && vigencia(p.vence, FECHA_MAQUETA).estado !== 'vigente' &&
      !renovacionAbierta(estado, personaId, p.reciboId))) {
      const equipo = recibos.find(r => r.id === pase.reciboId)?.equipo;
      contar(pase.reciboId, `Renovar ${equipo ?? 'autorización'}`, 1, `renovar:${pase.reciboId}`);
      filas[filas.length - 1].estado = vigencia(pase.vence, FECHA_MAQUETA).estado === 'vencido' ? 'Vencida' : 'Por vencer';
    }
    contar('respuestas', 'Respuestas de tu instructor', estado.mensajes.filter(m => m.de === personaId && m.respuesta && !m.vista).length, 'mensajes');
    for (const aviso of estado.anuncios.filter(a => a.tipo === 'Seguridad' && paraPersona(a.destino, persona) && !estado.lecturas[a.id]?.includes(personaId))) {
      contar(aviso.id, aviso.texto, 1, `anuncio:${aviso.id}`);
    }
  }
  if (rol === 'instructor') {
    const porAceptar = estado.solicitudes.filter(s => !s.decision && s.recibo.pasos[1].personaId === personaId && sinCerrar(estado, s.recibo));
    contar('solicitudes', 'Solicitudes por aceptar', porAceptar.length, 'alumnos', porAceptar.map(s => s.recibo.alumnoId));
    const activas = recibos.filter(r => r.pasos[1].personaId === personaId && siguienteRol(r) === 'instructor' && estado.solicitudes.some(s => s.recibo.id === r.id && s.decision?.estado === 'aceptada'));
    const porCertificar = activas.filter(r => !r.devoluciones?.length);
    const devueltos = activas.filter(r => r.devoluciones?.length);
    const sinResponder = estado.mensajes.filter(m => m.para === personaId && !m.respuesta);
    // «En curso», no «por certificar»: mientras falten pasos de la evaluación, todavía no se pueden certificar.
    contar('evaluaciones', 'Evaluaciones en curso', porCertificar.length, 'alumnos', porCertificar.map(r => r.alumnoId));
    contar('devoluciones', 'Certificados devueltos', devueltos.length, 'alumnos', devueltos.map(r => r.alumnoId));
    contar('mensajes', 'Mensajes sin responder', sinResponder.length, 'mensajes', sinResponder.map(m => m.de));
  }
  if (rol === 'jefatura') {
    contar('por-validar', 'Por validar', recibos.filter(r => persona?.area === personasV2.find(p => p.id === r.alumnoId)?.area && siguienteRol(r) === 'jefatura').length, 'validar');
  }
  // Con un acuerdo ya enviado, la necesidad espera a la otra persona: deja de ser un pendiente de quien la publicó.
  const conAcuerdo = (id: string) => estado.acuerdos.some(a => a.necesidadId === id && a.estado !== 'rechazado');
  for (const necesidad of estado.necesidades.filter(n => n.duenoId === personaId && n.estado === 'con interesados' && n.vence >= FECHA_MAQUETA.slice(0, 10) && !conAcuerdo(n.id))) {
    const cantidad = estado.intereses.filter(i => i.necesidadId === necesidad.id && !i.descartado).length;
    contar(necesidad.id, cantidad === 1 ? 'Una persona mostró interés en tu necesidad' : `${cantidad} personas mostraron interés en tu necesidad`, cantidad, `necesidad:${necesidad.id}`);
  }
  for (const acuerdo of estado.acuerdos.filter(a => a.elegidoId === personaId && a.estado === 'por confirmar')) {
    contar(acuerdo.necesidadId, 'Acuerdo por confirmar', 1, `necesidad:${acuerdo.necesidadId}`);
  }
  return filas;
}

export function cumplidoYAtencion(estado: EstadoMaqueta, area: Persona['area']) {
  const personas = operadoresDe(area);
  const esDelArea = (id: string) => personas.some(p => p.id === id);
  const atencion: { texto: string; destino: string }[] = [];
  const vigentes = pasesActuales(estado);
  const { sinAutorizacion } = personalAlDia(personas, vigentes, FECHA_MAQUETA);
  if (sinAutorizacion) atencion.push({ texto: `${sinAutorizacion} personas sin autorización`, destino: 'equipo' });
  const porVencer = vigentes.filter(p => esDelArea(p.personaId) && vigencia(p.vence, FECHA_MAQUETA).estado === 'por vencer').length;
  if (porVencer) atencion.push({ texto: `${porVencer} ${porVencer === 1 ? 'autorización vence' : 'autorizaciones vencen'} en los próximos 30 días`, destino: 'equipo' });
  for (const doc of estado.materiales) {
    if (!pendienteParaJefatura(doc, estado.lecturas, personas, FECHA_MAQUETA)) continue;
    const faltan = lectura(doc, estado.lecturas, personas).faltan.length;
    atencion.push({ texto: `${doc.titulo} sin leer: ${faltan} ${faltan === 1 ? 'persona' : 'personas'}`, destino: `documento:${doc.id}` });
  }
  for (const d of estado.desvios.filter(d => esDelArea(d.operadorId) && d.estado !== 'cerrado')) atencion.push({ texto: d.texto, destino: `desvio:${d.id}` });
  for (const o of estado.observaciones.filter(o => o.tipo === 'Alerta de entrenamiento' && personasV2.find(p => p.id === o.instructorId)?.area === area)) {
    atencion.push({ texto: o.texto, destino: `observacion:${o.id}` });
  }
  const mes = FECHA_MAQUETA.slice(0, 7);
  const validaciones = estado.recibos.filter(r => esDelArea(r.alumnoId) && r.pasos[2].fecha?.startsWith(mes)).length;
  const cumplido = validaciones ? [`${validaciones} ${validaciones === 1 ? 'certificado validado' : 'certificados validados'}`] : [];
  return { cumplido, atencion };
}

export function embudo(estado: EstadoMaqueta, area: Persona['area']) {
  const ids = new Set(operadoresDe(area).map(p => p.id));
  const solicitudes = estado.solicitudes.filter(s => ids.has(s.recibo.alumnoId));
  const recibos = estado.recibos.filter(r => ids.has(r.alumnoId) && sinCerrar(estado, r));
  const cerradas: Record<MotivoCierre, number> = { 'No se presentó': 0, 'Se reprogramó': 0, Otro: 0 };
  for (const c of estado.cierres) if (solicitudes.some(s => s.recibo.id === c.reciboId)) cerradas[c.motivo]++;
  return {
    solicitada: solicitudes.length,
    aceptada: solicitudes.filter(s => s.decision?.estado === 'aceptada').length,
    evaluada: recibos.filter(r => r.pasos[1].fecha || r.devoluciones?.length ||
      (estado.etapas[r.id]?.teorica === 5 && estado.etapas[r.id]?.practica === 5)).length,
    certificada: recibos.filter(r => r.pasos[1].fecha || r.devoluciones?.length).length,
    validada: recibos.filter(r => r.pasos[2].fecha).length,
    cerradas,
  };
}

export function promedioInstructor(evaluaciones: EvaluacionInstructor[], instructorId: string) {
  const propias = evaluaciones.filter(e => e.instructorId === instructorId);
  return propias.length ? Number((propias.reduce((suma, e) => suma + e.calificacion, 0) / propias.length).toFixed(1)) : null;
}

export function grupos(estado: EstadoMaqueta, area: Persona['area']) {
  const personas = operadoresDe(area);
  const pases = pasesActuales(estado);
  return gruposV2.map(grupo => {
    const miembros = personas.filter(p => p.grupo === grupo);
    return {
      grupo, personas: miembros.length,
      conAutorizacion: miembros.filter(p => pases.some(pase => pase.personaId === p.id && vigencia(pase.vence, FECHA_MAQUETA).estado !== 'vencido')).length,
      habilidades: miembros.reduce((suma, p) => suma + habilidades(p.id, estado).desbloqueadas.length, 0),
    };
  });
}

/** Renovación pedida y todavía abierta para una autorización. */
export function renovacionAbierta(estado: EstadoMaqueta, personaId: string, reciboId: string): boolean {
  return estado.solicitudes.some(s => s.recibo.alumnoId === personaId && estado.reemplazos[s.recibo.id] === reciboId &&
    s.decision?.estado !== 'rechazada' && !estado.cierres.some(c => c.reciboId === s.recibo.id));
}

/** Un rol está «al día» cuando no tiene nada que hacer él ahora. Lo que espera a otra persona, como una
 * renovación ya pedida, no lo quita. Incluye las señales sin revisar de la jefatura y los alumnos con pendientes
 * del instructor: se decide aquí y en ningún otro lugar. */
export function alDia(personaId: string, rol: Rol, estado: EstadoMaqueta, hoy: string): boolean {
  const persona = personasV2.find((p: Persona) => p.id === personaId);
  if (!persona) return false;
  if (rol === 'operador') {
    const porRenovar = pasesActuales(estado).some(p => p.personaId === personaId && vigencia(p.vence, hoy).estado !== 'vigente' &&
      !renovacionAbierta(estado, personaId, p.reciboId));
    const porLeer = estado.materiales.some(m => paraPersona(m.destino, persona) && !estado.lecturas[m.id]?.includes(personaId));
    // Todo lo demás que la app le lista como pendiente también espera por ella: una respuesta de su instructor, un
    // anuncio de seguridad, el interés de alguien en su necesidad o un acuerdo por confirmar. «Al día» nunca convive
    // con un pendiente contado en la misma pantalla.
    const otros = pendientes(estado, 'operador', personaId).filter(f => !f.destino.startsWith('renovar:') && !f.destino.startsWith('documento:'));
    return !porRenovar && !porLeer && otros.length === 0;
  }
  const propios = pendientes(estado, rol, personaId);
  // «Al día» se decide aquí y en ningún otro lugar: la escena, la frase y la abeja leen esta función.
  if (rol === 'instructor') return propios.every(f => f.cantidad === 0) && alumnosConPendiente(estado, personaId).length === 0;
  const area = persona.area;
  const porRevisarCalidad = estado.recibos.some(r => r.pasos[2].fecha && !estado.cierres.some(c => c.reciboId === r.id) &&
    (estado.calidad[r.id]?.estado ?? 'en-revision') === 'en-revision' && personasV2.some((p: Persona) => p.id === r.alumnoId && p.area === area));
  return propios.every(f => f.cantidad === 0) && !porRevisarCalidad && senalesPara(personaId, estado, hoy).length === 0;
}
