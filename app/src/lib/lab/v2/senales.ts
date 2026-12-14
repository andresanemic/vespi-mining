// Lo que la app nota por sí sola.
// La app lee el conjunto y dice dónde mirar: no acusa ni decide. Son reglas simples sobre los datos, no un modelo
// que aprende, y la pantalla no lo insinúa. Las señales suben: a la jefatura, las de su área; al instructor, las
// de sus alumnos y sus documentos; al operador, solo las propias. Los umbrales son de la maqueta.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { cifraArea, operadoresDe, pasesActuales, renovacionAbierta, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { handicap } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { destinatarios } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estaciones } from './camino.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosDe, enManosDe } from './tramite.ts';
import type { Persona, Recibo } from '../three-step';
import type { Ruta } from './rutas';
import type { Actor, EstadoMaqueta, Material } from './tipos';

export const TIPOS_SENAL = ['certifica-rapido', 'sin-brechas', 'espera-larga', 'grupo-atras', 'documento-sin-leer', 'vencen-juntas',
  'alerta-entrenamiento', 'sin-avance', 'brecha-repetida', 'vence-pronto', 'falta-para-etapa'] as const;
export type TipoSenal = typeof TIPOS_SENAL[number];
export type Senal = {
  id: string; tipo: TipoSenal; alcance: 'area' | 'grupo' | 'propia'; destinatarioId: string; sujetoId: string;
  frase: string; porQue: string; destino: Ruta; urgencia: 1 | 2 | 3;
  /** La fecha del hecho que la provocó: si el asunto vuelve a ocurrir, es otra señal. */
  ocurrencia: string;
  /** Desde cuándo pide atención, o su fecha límite: a igual urgencia va primero la más cercana. */
  plazo: string;
};

export const UMBRALES = {
  certificaRapido: { minimo: 4, dias: 7, veces: 2 },
  sinBrechas: { evaluaciones: 5 },
  esperaLarga: { dias: 5 },
  grupoAtras: { puntos: 20, personas: 3 },
  documentoSinLeer: { dias: 7, fraccion: .5 },
  vencenJuntas: { autorizaciones: 5, dias: 30 },
  sinAvance: { dias: 30 },
  brechaRepetida: { alumnos: 3 },
  vencePronto: { dias: 30 },
} as const;

const DIA = 86_400_000;
const dia = (fecha: string) => fecha.slice(0, 10);
const diasEntre = (desde: string, hasta: string) => (Date.parse(hasta) - Date.parse(desde)) / DIA;
const masDias = (fecha: string, dias: number) => new Date(Date.parse(fecha) + dias * DIA).toISOString().slice(0, 10);
// Con un «word joiner» a cada lado del guion, para que la fecha no se parta en dos líneas.
const corta = (fecha: string) => dia(fecha).split('-').reverse().join('\u2060-\u2060');
const numero = (valor: number) => (Number.isInteger(valor) ? String(valor) : valor.toFixed(1)).replace('.', ',');
const plural = (n: number, uno: string, varios: string) => n === 1 ? `1 ${uno}` : `${n} ${varios}`;
const persona = (id: string): Persona | undefined => personasV2.find((p: Persona) => p.id === id);
const nombre = (id: string) => persona(id)?.nombre ?? 'Una persona';
const lunesDe = (fecha: string) => {
  const d = new Date(dia(fecha) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
};
const abierto = (estado: EstadoMaqueta, r: Recibo) => !estado.cierres.some(c => c.reciboId === r.id);

type Base = Omit<Senal, 'id' | 'destinatarioId'>;
type Pase = { personaId: string; reciboId: string; vence: string };

function documentoSinLeer(doc: Material, estado: EstadoMaqueta, hoy: string, destino: Ruta): Base | null {
  const para: string[] = destinatarios(doc.destino, personasV2);
  const leyeron = para.filter(id => estado.lecturas[doc.id]?.includes(id)).length;
  const dias = Math.floor(diasEntre(doc.publicadoEn, hoy));
  if (!para.length || dias <= UMBRALES.documentoSinLeer.dias || leyeron >= para.length * UMBRALES.documentoSinLeer.fraccion) return null;
  const faltan = para.length - leyeron;
  return {
    tipo: 'documento-sin-leer', alcance: 'grupo', sujetoId: doc.id, urgencia: 2, destino,
    frase: `«${doc.titulo}» lleva ${dias} días publicado y lo leyeron ${leyeron} de ${para.length}.`,
    porQue: faltan === 1 ? 'Falta 1 persona por confirmar la lectura.' : `Faltan ${faltan} personas por confirmar la lectura.`,
    ocurrencia: dia(doc.publicadoEn), plazo: masDias(doc.publicadoEn, UMBRALES.documentoSinLeer.dias),
  };
}

const esReciente = (r: Recibo, hoy: string) => !!r.pasos[1].fecha && diasEntre(r.pasos[1].fecha, hoy) < UMBRALES.certificaRapido.dias;

/** Las certificaciones de un instructor que una señal de la jefatura cuenta: es la lista a la que esa señal lleva. */
export function certificacionesDe(instructorId: string, cuales: 'recientes' | 'todas', estado: EstadoMaqueta, hoy: string, actor: Actor): Recibo[] {
  const area = persona(instructorId)?.area;
  // Solo la jefatura del área de ese instructor: la lista nombra a personas, y de otras áreas se ven cifras.
  if (actor.rol !== 'jefatura' || !area || persona(actor.personaId)?.area !== area) return [];
  return estado.recibos.filter(r => persona(r.alumnoId)?.area === area && abierto(estado, r) && r.pasos[1].personaId === instructorId &&
    !!r.pasos[1].fecha && (cuales === 'todas' || esReciente(r, hoy)))
    .sort((a, b) => b.pasos[1].fecha!.localeCompare(a.pasos[1].fecha!));
}

function deJefatura(jefa: Persona, estado: EstadoMaqueta, hoy: string): Base[] {
  const area = jefa.area;
  const delArea = (id: string) => persona(id)?.area === area;
  const instructores: Persona[] = personasV2.filter((p: Persona) => p.rol === 'instructor' && p.area === area);
  const recibos = estado.recibos.filter(r => delArea(r.alumnoId) && abierto(estado, r));
  const senales: Base[] = [];
  // La señal lleva a las certificaciones que su frase cuenta: `recientes`, las de los últimos días; `todas`, las del instructor.
  const certificaciones = (instructorId: string, cuales: 'recientes' | 'todas'): Ruta => ({ rol: 'jefatura', seccion: 'validar', detalle: `certificaciones:${instructorId}:${cuales}` });

  // Certifica mucho más rápido que el resto. Cuenta recibos, no firmas: una devolución y nueva certificación es una.
  const { minimo, dias: lapso, veces } = UMBRALES.certificaRapido;
  // Todo lo certificado desde hace `lapso` días, también lo de los últimos minutos.
  const recientes = recibos.filter(r => esReciente(r, hoy));
  const conAlguna = instructores.filter(i => recientes.some(r => r.pasos[1].personaId === i.id));
  if (conAlguna.length >= 2) {
    const promedio = recientes.length / conAlguna.length;
    for (const instructor of conAlguna) {
      const suyas = recientes.filter(r => r.pasos[1].personaId === instructor.id).map(r => r.pasos[1].fecha!).sort();
      if (suyas.length < minimo || suyas.length < veces * promedio) continue;
      senales.push({
        tipo: 'certifica-rapido', alcance: 'area', sujetoId: instructor.id, urgencia: 3, destino: certificaciones(instructor.id, 'recientes'),
        frase: `${instructor.nombre} certificó ${suyas.length} evaluaciones en ${lapso} días.`,
        porQue: `El promedio de los instructores del área en ese lapso es ${numero(promedio)}. Conviene revisar una de esas certificaciones.`,
        ocurrencia: dia(suyas.at(-1)!), plazo: dia(suyas[0]),
      });
    }
  }

  // Nunca registra brechas.
  const certificadas = (id: string) => recibos.filter(r => r.pasos[1].personaId === id && r.pasos[1].fecha);
  const conBrecha = (lista: Recibo[]) => lista.filter(r => estado.brechas[r.id]).length;
  for (const instructor of instructores) {
    const suyas = certificadas(instructor.id);
    const tieneBrechas = recibos.some(r => r.pasos[1].personaId === instructor.id && estado.brechas[r.id]);
    if (suyas.length < UMBRALES.sinBrechas.evaluaciones || tieneBrechas) continue;
    const deOtros = instructores.filter(i => i.id !== instructor.id).flatMap(i => certificadas(i.id));
    const ultima = dia(suyas.map(r => r.pasos[1].fecha!).sort().at(-1)!);
    senales.push({
      tipo: 'sin-brechas', alcance: 'area', sujetoId: instructor.id, urgencia: 2, destino: certificaciones(instructor.id, 'todas'),
      frase: `${instructor.nombre} cerró ${suyas.length} evaluaciones sin registrar brechas.`,
      porQue: deOtros.length ? `Los demás instructores del área registraron brechas en ${Math.round(10 * conBrecha(deOtros) / deOtros.length)} de cada 10.`
        : 'Ningún otro instructor del área tiene evaluaciones cerradas.',
      ocurrencia: ultima, plazo: ultima,
    });
  }

  // Un trámite que espera demasiado en las mismas manos.
  for (const recibo of recibos) {
    const manos = enManosDe(recibo, estado);
    if (!manos || diasEntre(manos.desde, hoy) <= UMBRALES.esperaLarga.dias) continue;
    senales.push({
      tipo: 'espera-larga', alcance: 'area', sujetoId: recibo.id, urgencia: 3,
      destino: { rol: 'jefatura', seccion: 'validar', detalle: 'certificado:' + recibo.id },
      frase: `La solicitud de ${nombre(recibo.alumnoId)} lleva ${Math.floor(diasEntre(manos.desde, hoy))} días con ${manos.personaId === jefa.id ? 'la jefatura' : nombre(manos.personaId)}.`,
      porQue: `Lo habitual en el área es menos de ${UMBRALES.esperaLarga.dias} días.`,
      ocurrencia: dia(manos.desde), plazo: masDias(manos.desde, UMBRALES.esperaLarga.dias),
    });
  }

  // Un grupo que se queda atrás.
  const total: { alDia: number; total: number; porcentaje: number | null } = cifraArea(estado, area, hoy);
  const pases: Pase[] = pasesActuales(estado);
  const estaAlDia = (id: string) => {
    const propios = pases.filter(p => p.personaId === id);
    return propios.length > 0 && propios.every(p => vigencia(p.vence, hoy).estado !== 'vencido');
  };
  for (const grupo of [1, 2, 3, 4] as const) {
    const miembros: Persona[] = operadoresDe(area).filter((p: Persona) => p.grupo === grupo);
    const alDia = miembros.filter(p => estaAlDia(p.id)).length;
    if (miembros.length < UMBRALES.grupoAtras.personas || total.porcentaje === null) continue;
    if (100 * total.alDia / total.total - 100 * alDia / miembros.length < UMBRALES.grupoAtras.puntos) continue;
    senales.push({
      tipo: 'grupo-atras', alcance: 'area', sujetoId: `${area}:${grupo}`, urgencia: 2,
      destino: { rol: 'jefatura', seccion: 'equipo', detalle: 'grupo:' + grupo },
      frase: `El grupo ${grupo} tiene ${alDia} de ${miembros.length} personas al día.`,
      porQue: `El área completa tiene ${total.alDia} de ${total.total}.`,
      ocurrencia: lunesDe(hoy), plazo: lunesDe(hoy),
    });
  }

  // Un documento que casi nadie leyó.
  for (const doc of estado.materiales.filter(m => m.destino.tipo === 'todos' || m.destino.area === area)) {
    const senal = documentoSinLeer(doc, estado, hoy, { rol: 'jefatura', seccion: 'equipo', detalle: 'documento:' + doc.id });
    if (senal) senales.push({ ...senal, alcance: 'area' });
  }

  // Muchas autorizaciones que vencen en la misma semana.
  const porSemana = new Map<string, Pase[]>();
  for (const pase of pases.filter(p => delArea(p.personaId))) {
    const faltan = vigencia(pase.vence, hoy).dias;
    if (faltan < 0 || faltan > UMBRALES.vencenJuntas.dias) continue;
    porSemana.set(lunesDe(pase.vence), [...(porSemana.get(lunesDe(pase.vence)) ?? []), pase]);
  }
  for (const [lunes, lista] of porSemana) {
    if (lista.length < UMBRALES.vencenJuntas.autorizaciones) continue;
    const personas = new Set(lista.map(p => p.personaId)).size;
    senales.push({
      tipo: 'vencen-juntas', alcance: 'area', sujetoId: 'semana:' + lunes, urgencia: 3,
      destino: { rol: 'jefatura', seccion: 'equipo', detalle: 'semana:' + lunes },
      frase: `${lista.length} autorizaciones vencen en la semana del ${corta(lunes)}.`,
      porQue: `Son ${plural(personas, 'persona', 'personas')} del área que quedarían sin operar ese equipo.`,
      ocurrencia: lunes, plazo: lunes,
    });
  }

  // La alerta de entrenamiento que levanta un instructor (el aviso que Francisco le dio a ese rol).
  for (const o of estado.observaciones.filter(x => x.tipo === 'Alerta de entrenamiento' && persona(x.instructorId)?.area === area)) {
    senales.push({
      tipo: 'alerta-entrenamiento', alcance: 'area', sujetoId: o.id, urgencia: 3,
      destino: { rol: 'jefatura', seccion: 'equipo', detalle: 'observacion:' + o.id },
      frase: `${nombre(o.instructorId)} levantó una alerta de entrenamiento.`, porQue: `«${o.texto}»`,
      ocurrencia: dia(o.fecha), plazo: dia(o.fecha),
    });
  }
  return senales;
}

function deInstructor(instructor: Persona, estado: EstadoMaqueta, hoy: string): Base[] {
  const alumnos: Persona[] = alumnosDe(instructor.id, estado);
  const senales: Base[] = [];
  // Quién lleva tiempo sin avanzar.
  for (const alumno of alumnos) {
    if (handicap(alumno.id, estado).nivel === 4) continue;
    const propios = new Set(estado.recibos.filter(r => r.alumnoId === alumno.id).map(r => r.id));
    // La revisión de calidad de un certificado antiguo no es actividad de la persona.
    const ultimo = estado.hechos.filter(h => h.tipo !== 'revisada' && h.tipo !== 'anulada' && (h.por === alumno.id || propios.has(h.ref)))
      .map(h => h.fecha).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
    if (ultimo && diasEntre(ultimo, hoy) <= UMBRALES.sinAvance.dias) continue;
    senales.push({
      tipo: 'sin-avance', alcance: 'grupo', sujetoId: alumno.id, urgencia: 1,
      destino: { rol: 'instructor', seccion: 'alumnos', detalle: 'alumno:' + alumno.id },
      frase: ultimo ? `${alumno.nombre} lleva ${Math.floor(diasEntre(ultimo, hoy))} días sin actividad.` : `${alumno.nombre} no tiene actividad registrada.`,
      porQue: ultimo ? `Su último registro es del ${corta(ultimo)}.` : 'No tiene registros todavía.',
      ocurrencia: ultimo ? dia(ultimo) : 'sin-registro', plazo: ultimo ? masDias(ultimo, UMBRALES.sinAvance.dias) : dia(hoy),
    });
  }
  // Qué brecha se repite en varios alumnos.
  const suyos = new Set(alumnos.map(a => a.id));
  const porClave = new Map<string, { texto: string; alumnos: Set<string>; desde: string[] }>();
  for (const recibo of estado.recibos.filter(r => suyos.has(r.alumnoId) && abierto(estado, r))) {
    const brecha = estado.brechas[recibo.id];
    if (!brecha?.clave || brecha.cerrada) continue;
    const grupo = porClave.get(brecha.clave) ?? { texto: brecha.texto, alumnos: new Set<string>(), desde: [] };
    grupo.alumnos.add(recibo.alumnoId);
    grupo.desde.push(recibo.pasos[0].fecha ?? hoy);
    porClave.set(brecha.clave, grupo);
  }
  for (const [clave, grupo] of porClave) {
    if (grupo.alumnos.size < UMBRALES.brechaRepetida.alumnos) continue;
    const ultima = grupo.desde.sort().at(-1)!;
    senales.push({
      tipo: 'brecha-repetida', alcance: 'grupo', sujetoId: 'brecha:' + clave, urgencia: 2,
      destino: { rol: 'instructor', seccion: 'alumnos', detalle: 'brecha:' + clave },
      frase: `La brecha «${grupo.texto}» está abierta en ${grupo.alumnos.size} de tus alumnos.`, porQue: 'Conviene repasarla con el grupo.',
      ocurrencia: dia(ultima), plazo: dia(ultima),
    });
  }
  // Qué documento suyo no se lee.
  for (const doc of estado.materiales.filter(m => m.autorId === instructor.id)) {
    const senal = documentoSinLeer(doc, estado, hoy, { rol: 'instructor', seccion: 'documentos', detalle: 'documento:' + doc.id });
    if (senal) senales.push(senal);
  }
  return senales;
}

function deOperador(operador: Persona, estado: EstadoMaqueta, hoy: string): Base[] {
  const senales: Base[] = [];
  const propios: Pase[] = pasesActuales(estado).filter((p: Pase) => p.personaId === operador.id);
  const porVencer = propios.filter(p => vigencia(p.vence, hoy).dias <= UMBRALES.vencePronto.dias);
  for (const pase of porVencer) {
    if (renovacionAbierta(estado, operador.id, pase.reciboId)) continue;
    const equipo = estado.recibos.find(r => r.id === pase.reciboId)?.equipo ?? 'tu equipo';
    const dias: number = vigencia(pase.vence, hoy).dias;
    senales.push({
      tipo: 'vence-pronto', alcance: 'propia', sujetoId: pase.reciboId, urgencia: 3,
      destino: { rol: 'operador', seccion: 'autorizaciones', detalle: 'renovar:' + pase.reciboId },
      frase: dias < 0 ? `Tu autorización de ${equipo} venció el ${corta(pase.vence)}.`
        : `Tu autorización de ${equipo} vence en ${plural(dias, 'día', 'días')}.`,
      porQue: 'Aún no pides la renovación.', ocurrencia: dia(pase.vence), plazo: dia(pase.vence),
    });
  }
  // Lo que le falta para la etapa siguiente.
  const pedidoAbierto = estado.solicitudes.some(s => {
    const recibo = estado.recibos.find(r => r.id === s.recibo.id) ?? s.recibo;
    return recibo.alumnoId === operador.id && s.decision?.estado !== 'rechazada' && !recibo.pasos[2].fecha && abierto(estado, recibo);
  });
  const siguiente: { nombre: string } | undefined = estaciones(operador.id, estado).find((e: { estado: string }) => e.estado === 'siguiente');
  if (propios.length && !porVencer.length && !pedidoAbierto && siguiente) {
    senales.push({
      tipo: 'falta-para-etapa', alcance: 'propia', sujetoId: 'etapa', urgencia: 1,
      destino: { rol: 'operador', seccion: 'instruccion', detalle: 'solicitar' },
      frase: `Te falta una evaluación para ${siguiente.nombre}.`, porQue: 'Tienes todo lo demás vigente.',
      ocurrencia: siguiente.nombre, plazo: dia(hoy),
    });
  }
  return senales;
}

function todas(personaId: string, estado: EstadoMaqueta, hoy: string): Senal[] {
  const quien = persona(personaId);
  if (!quien) return [];
  const base = quien.rol === 'jefatura' ? deJefatura(quien, estado, hoy) : quien.rol === 'instructor' ? deInstructor(quien, estado, hoy) : deOperador(quien, estado, hoy);
  return base.map(s => ({ ...s, destinatarioId: personaId, id: `${s.tipo}:${s.sujetoId}:${s.ocurrencia}` }));
}

/** La huella de lo revisado (acuerdo, punto 8: «revisar deja huella»): las señales que esa persona ya revisó y que
 * siguen ocurriendo, con cuándo las revisó, la más reciente primero. */
export function senalesRevisadasDe(personaId: string, estado: EstadoMaqueta, hoy: string): (Senal & { revisadaEn: string })[] {
  return todas(personaId, estado, hoy).flatMap(s => {
    const revisadaEn = estado.senalesRevisadas[`${personaId}|${s.id}`];
    return revisadaEn ? [{ ...s, revisadaEn }] : [];
  }).sort((a, b) => Date.parse(b.revisadaEn) - Date.parse(a.revisadaEn));
}

/** Las señales de una persona, ordenadas por urgencia y por plazo, sin las que ella ya revisó. */
export function senalesPara(personaId: string, estado: EstadoMaqueta, hoy: string): Senal[] {
  return todas(personaId, estado, hoy)
    .filter(s => !estado.senalesRevisadas[`${personaId}|${s.id}`])
    .sort((a, b) => b.urgencia - a.urgencia || a.plazo.localeCompare(b.plazo) || TIPOS_SENAL.indexOf(a.tipo) - TIPOS_SENAL.indexOf(b.tipo));
}

export function senalDelDia(personaId: string, estado: EstadoMaqueta, hoy: string): Senal | null {
  return senalesPara(personaId, estado, hoy)[0] ?? null;
}
