// La lógica de las reglas de la app.
// Cada prueba cita la fila de la tabla que comprueba. Los casos salen de los datos de partida.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial, reducir, restaurar, serializar, type Accion } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alDia, cifraArea, pasesActuales } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { habilidades, indiceCumplimiento, personasPorTramo } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { lugarDe, personasPorEstacion } from './camino.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { rutaValida } from './rutas.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosDe, enManosDe, instructorDe } from './tramite.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { senalDelDia, senalesPara, senalesRevisadasDe, TIPOS_SENAL, UMBRALES } from './senales.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoCalidad, porRevisar } from './calidad.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { elegibilidad, elegibilidadGrupo } from './beneficios.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { AYUDAS, entradasGuia, muestraBienvenida, pasosBienvenida, preguntaPrimeraVez } from './guia.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { puedeAbrir, veTrabajo } from './permisos.ts';
import type { Actor, EstadoMaqueta } from './tipos';

type P = { id: string; nombre: string; rol: string; area: string; grupo: number };
type S = { id: string; tipo: string; destinatarioId: string; sujetoId: string; frase: string; porQue: string; urgencia: number; ocurrencia: string; destino: { rol: 'operador' | 'instructor' | 'jefatura'; seccion: string; detalle?: string } };
const hoy = FECHA_MAQUETA;
const T: P[] = personasV2.filter((p: P) => p.rol === 'operador' && p.area === 'Transporte');
const eliana: Actor = { rol: 'operador', personaId: 'alumno-1' };
const gabriel: Actor = { rol: 'instructor', personaId: 'instructor' };
const jefatura: Actor = { rol: 'jefatura', personaId: 'jefatura' };
const op = (i: number): Actor => ({ rol: 'operador', personaId: T[i].id });
const inicial = (): EstadoMaqueta => estadoInicial();
const aplicar = (estado: EstadoMaqueta, accion: Accion): EstadoMaqueta => {
  const r = reducir(estado, accion);
  assert.equal(r.error, null, JSON.stringify(accion));
  return r.estado;
};
const rechaza = (estado: EstadoMaqueta, accion: Accion) => {
  const r = reducir(estado, accion);
  assert.strictEqual(r.estado, estado, 'no cambia el estado: ' + JSON.stringify(accion));
  assert.ok(r.error);
};
type Manos = { rol: string; personaId: string; desde: string };
type Eleg = { elegible: boolean; cumple: string[]; falta: string[] };
const manos = (recibo: EstadoMaqueta['recibos'][number], estado: EstadoMaqueta) => enManosDe(recibo, estado) as Manos;
const eleg = (personaId: string, estado: EstadoMaqueta): Eleg => elegibilidad(personaId, estado, hoy) as Eleg;
const grupoEleg = (area: 'Transporte' | 'Perforación', grupo: 1 | 2 | 3 | 4, estado: EstadoMaqueta) => elegibilidadGrupo(area, grupo, estado, hoy) as { alDia: number; total: number; elegible: boolean } | null;
const tipos = (personaId: string, estado: EstadoMaqueta): string[] => senalesPara(personaId, estado, hoy).map((s: S) => s.tipo);
const una = (personaId: string, tipo: string, estado: EstadoMaqueta): S => {
  const s = senalesPara(personaId, estado, hoy).find((x: S) => x.tipo === tipo);
  assert.ok(s, `${personaId} recibe ${tipo}`);
  return s;
};

// ── Datos de partida ────────────────────────────────────────────────────────
test('datos: tres instructores en Transporte y uno por cada otra área; cada operador tiene el suyo', () => {
  const instructores: P[] = personasV2.filter((p: P) => p.rol === 'instructor');
  assert.equal(instructores.filter(p => p.area === 'Transporte').length, 3);
  for (const area of ['Carguío', 'Servicios', 'Perforación']) assert.equal(instructores.filter(p => p.area === area).length, 1, area);
  const e = inicial();
  assert.equal(instructorDe('alumno-1', e), 'instructor');
  assert.equal(alumnosDe('instructor', e).length, 12, 'Gabriel lleva los grupos 1 y 2');
  assert.ok(alumnosDe('instructor', e).every((p: P) => p.area === 'Transporte' && p.grupo <= 2));
  const de3 = instructorDe(T[2].id, e), de4 = instructorDe(T[3].id, e);
  assert.notEqual(de3, 'instructor'); assert.notEqual(de4, 'instructor'); assert.notEqual(de3, de4);
  assert.ok(e.recibos.every(r => r.pasos[1].personaId === instructorDe(r.alumnoId, e)), 'cada recibo lo firma el instructor de esa persona');
});

test('trámite: quién lo tiene y desde cuándo se cuenta desde el último hecho, no desde la creación', () => {
  let e = inicial();
  e = aplicar(e, { tipo: 'pedir', actor: eliana, programa: 'Más', equipo: 'CAEX serie E', tema: 'Evaluación en CAEX serie E' });
  const id = e.solicitudes.at(-1)!.recibo.id;
  const recibo = () => e.recibos.find(r => r.id === id)!;
  const pedida = manos(recibo(), e);
  assert.deepEqual([pedida.rol, pedida.personaId], ['instructor', 'instructor']);
  e = aplicar(e, { tipo: 'responderSolicitud', actor: gabriel, reciboId: id, decision: 'aceptada' });
  const aceptada = manos(recibo(), e);
  assert.ok(aceptada.desde > pedida.desde, 'aceptar mueve la fecha');
  for (const etapa of ['teorica', 'practica'] as const) for (let paso = 1; paso <= 5; paso++) e = aplicar(e, { tipo: 'completarPasoEtapa', actor: gabriel, reciboId: id, etapa, paso });
  const conEtapas = manos(recibo(), e);
  assert.ok(conEtapas.desde > aceptada.desde, 'registrar una etapa mueve la fecha');
  e = aplicar(e, { tipo: 'certificar', actor: gabriel, reciboId: id });
  assert.deepEqual([manos(recibo(), e).rol, manos(recibo(), e).personaId], ['jefatura', 'jefatura']);
  const devuelta = aplicar(e, { tipo: 'devolver', actor: jefatura, reciboId: id, comentario: 'Falta el registro del turno.' });
  assert.equal(manos(devuelta.recibos.find(r => r.id === id)!, devuelta).rol, 'instructor');
  e = aplicar(e, { tipo: 'validar', actor: jefatura, reciboId: id });
  assert.equal(enManosDe(recibo(), e), null, 'validado, ya no espera a nadie');
});

// ── Señales ──────────────────────────────────────────────────
test('señales: los once tipos existen, con sus umbrales', () => {
  assert.deepEqual([...TIPOS_SENAL].sort(), ['alerta-entrenamiento', 'brecha-repetida', 'certifica-rapido', 'documento-sin-leer', 'espera-larga',
    'falta-para-etapa', 'grupo-atras', 'sin-avance', 'sin-brechas', 'vence-pronto', 'vencen-juntas']);
  assert.equal(UMBRALES.certificaRapido.minimo, 4);
  assert.equal(UMBRALES.esperaLarga.dias, 5);
});

test('señales de la jefatura: un caso que produce cada tipo y uno que no, con su porqué en números', () => {
  const e = inicial();
  const recibe = senalesPara('jefatura', e, hoy) as S[];
  for (const tipo of ['certifica-rapido', 'sin-brechas', 'espera-larga', 'grupo-atras', 'documento-sin-leer', 'vencen-juntas', 'alerta-entrenamiento']) {
    assert.ok(recibe.some(s => s.tipo === tipo), 'la jefatura recibe ' + tipo);
  }
  for (const s of recibe) {
    assert.equal(s.destinatarioId, 'jefatura');
    assert.doesNotMatch(s.frase + s.porQue, /NaN|Infinity|undefined/);
    assert.match(s.frase + ' ' + s.porQue, /\d|«/, 'dice por qué, con sus números: ' + s.tipo);
    assert.ok(rutaValida(s.destino) && s.destino.rol === 'jefatura', 'Revisar lleva a un lugar que existe: ' + s.tipo);
    assert.equal(s.id, `${s.tipo}:${s.sujetoId}:${s.ocurrencia}`);
  }
  // Positivo y negativo por tipo.
  const rapido = recibe.filter(s => s.tipo === 'certifica-rapido');
  assert.deepEqual(rapido.map(s => s.sujetoId), [instructorDe(T[3].id, e)], 'solo el instructor del grupo 4 certifica rápido');
  const sinBrechas = recibe.filter(s => s.tipo === 'sin-brechas');
  assert.deepEqual(sinBrechas.map(s => s.sujetoId), [instructorDe(T[2].id, e)], 'solo el instructor del grupo 3 nunca registró brechas');
  assert.deepEqual(recibe.filter(s => s.tipo === 'grupo-atras').map(s => s.sujetoId), ['Transporte:4']);
  const sinLeer = recibe.filter(s => s.tipo === 'documento-sin-leer').map(s => s.sujetoId);
  assert.ok(sinLeer.length === 1 && sinLeer[0] !== 'freno-servicio', 'el procedimiento del freno tiene lectura suficiente');
  assert.equal(recibe.filter(s => s.tipo === 'espera-larga').length, 1, 'un solo trámite lleva más de 5 días en las mismas manos');
  assert.equal(recibe.filter(s => s.tipo === 'vencen-juntas').length, 1);
  assert.equal(recibe.filter(s => s.tipo === 'alerta-entrenamiento').length, 1, 'las otras observaciones no son alerta');
});

test('señales: cada destinatario recibe las suyas y ninguna de otra persona llega a un operador', () => {
  const e = inicial();
  assert.deepEqual(tipos('alumno-1', e), ['vence-pronto'], 'Eliana: su autorización vence pronto');
  assert.equal(una('alumno-1', 'vence-pronto', e).destino.rol, 'operador');
  assert.deepEqual(tipos(T[2].id, e), ['falta-para-etapa'], 'sin nada por vencer y con una etapa por delante');
  assert.deepEqual(tipos(T[12].id, e), [], 'con una evaluación abierta no falta pedirla');
  for (const p of T) for (const s of senalesPara(p.id, e, hoy) as S[]) {
    assert.equal(s.sujetoId.includes(p.id) || s.sujetoId.startsWith('certificado-') || s.sujetoId === 'etapa', true, 'el sujeto es propio');
    assert.equal(s.destinatarioId, p.id);
    assert.equal(s.destino.rol, 'operador');
  }
  const deGabriel = tipos('instructor', e);
  assert.deepEqual([...deGabriel].sort(), ['brecha-repetida', 'sin-avance']);
  assert.equal(una('instructor', 'sin-avance', e).sujetoId, T[9].id);
  assert.match(una('instructor', 'brecha-repetida', e).frase, /3 de tus alumnos/);
  const otro = instructorDe(T[2].id, e);
  assert.ok(tipos(otro, e).includes('documento-sin-leer'), 'el instructor que publicó el documento sin leer lo recibe');
  assert.ok(!tipos('instructor', e).includes('documento-sin-leer'));
});

test('señales: sin dos instructores no hay «certifica rápido»; una devolución y nueva certificación cuenta una vez', () => {
  const e = inicial();
  const de4 = instructorDe(T[3].id, e);
  const soloUno = { ...e, recibos: e.recibos.filter(r => r.pasos[1].personaId === de4) };
  assert.ok(!tipos('jefatura', soloUno).includes('certifica-rapido'), 'no se compara a un instructor consigo mismo');
  // El instructor del grupo 3 tiene una certificación esta semana. Devuelta y certificada otra vez sigue siendo una.
  const de3 = instructorDe(T[2].id, e);
  const suyo = e.recibos.find(r => r.pasos[1].personaId === de3 && r.pasos[1].fecha && !r.pasos[2].fecha)!;
  let d = aplicar(e, { tipo: 'devolver', actor: jefatura, reciboId: suyo.id, comentario: 'Falta la firma del turno.' });
  d = aplicar(d, { tipo: 'registrarCorreccion', actor: { rol: 'instructor', personaId: de3 }, reciboId: suyo.id, texto: 'Se agregó la firma del turno.' });
  d = aplicar(d, { tipo: 'certificar', actor: { rol: 'instructor', personaId: de3 }, reciboId: suyo.id });
  assert.ok(!senalesPara('jefatura', d, hoy).some((s: S) => s.tipo === 'certifica-rapido' && s.sujetoId === de3));
});

test('señales: revisar la oculta solo a quien la revisó; el mismo asunto en otra fecha vuelve; el orden es por urgencia y plazo', () => {
  const e = inicial();
  const lista = senalesPara('jefatura', e, hoy) as S[];
  assert.deepEqual(lista.map(s => s.urgencia), [...lista.map(s => s.urgencia)].sort((a, b) => b - a), 'de mayor a menor urgencia');
  const delDia = senalDelDia('jefatura', e, hoy) as S;
  assert.equal(delDia.id, lista[0].id);
  assert.equal(delDia.tipo, 'certifica-rapido', 'a igual urgencia, la que empezó antes');
  rechaza(e, { tipo: 'revisarSenal', actor: eliana, senalId: delDia.id });
  const revisada = aplicar(e, { tipo: 'revisarSenal', actor: jefatura, senalId: delDia.id });
  assert.ok(!senalesPara('jefatura', revisada, hoy).some((s: S) => s.id === delDia.id));
  assert.notEqual((senalDelDia('jefatura', revisada, hoy) as S).id, delDia.id, 'aparece la siguiente');
  rechaza(revisada, { tipo: 'revisarSenal', actor: jefatura, senalId: delDia.id });
  // Lo que revisa la jefatura no se lo oculta al instructor que publicó el documento.
  const doc = una('jefatura', 'documento-sin-leer', e);
  const autor = e.materiales.find(m => m.id === doc.sujetoId)!.autorId;
  const vista = aplicar(e, { tipo: 'revisarSenal', actor: jefatura, senalId: doc.id });
  assert.ok(tipos(autor, vista).includes('documento-sin-leer'));
  // El mismo asunto, en otra fecha, es otra señal.
  const alerta = una('jefatura', 'alerta-entrenamiento', e);
  let otra = aplicar(e, { tipo: 'revisarSenal', actor: jefatura, senalId: alerta.id });
  assert.ok(!tipos('jefatura', otra).includes('alerta-entrenamiento'));
  otra = aplicar(otra, { tipo: 'registrarObservacion', actor: gabriel, clase: 'Alerta de entrenamiento', texto: 'Dos evaluaciones prácticas quedaron sin fecha.' });
  assert.ok(tipos('jefatura', otra).includes('alerta-entrenamiento'), 'una alerta nueva vuelve a señalarse');
  assert.equal(senalDelDia(T[12].id, e, hoy), null, 'sin señales no hay señal del día');
});

test('señales: una señal desaparece sola cuando su regla deja de cumplirse', () => {
  const e = inicial();
  const renovada = aplicar(e, { tipo: 'renovar', actor: eliana, reciboId: una('alumno-1', 'vence-pronto', e).sujetoId });
  assert.deepEqual(tipos('alumno-1', renovada), [], 'con la renovación pedida, deja de avisar');
});

test('señales: lo revisado deja huella, con su frase y cuándo se revisó, la más reciente primero', () => {
  const e = inicial();
  assert.deepEqual(senalesRevisadasDe('jefatura', e, hoy), []);
  const [primera, segunda] = senalesPara('jefatura', e, hoy) as S[];
  let r = aplicar(e, { tipo: 'revisarSenal', actor: jefatura, senalId: primera.id });
  r = aplicar(r, { tipo: 'revisarSenal', actor: jefatura, senalId: segunda.id });
  const huella = senalesRevisadasDe('jefatura', r, hoy) as (S & { revisadaEn: string })[];
  assert.deepEqual(huella.map(s => s.id), [segunda.id, primera.id]);
  assert.equal(huella[1].frase, primera.frase);
  assert.ok(Number.isFinite(Date.parse(huella[0].revisadaEn)));
  assert.deepEqual(senalesRevisadasDe('instructor', r, hoy), [], 'la huella es de quien revisó');
});

// ── Revisión de calidad ──────────────────────────────────────
test('calidad: toda certificación validada entra en revisión; de partida hay revisadas, en revisión y una anulada', () => {
  const e = inicial();
  const validadas = e.recibos.filter(r => r.pasos[2].fecha);
  const estados = validadas.map(r => estadoCalidad(r.id, e));
  for (const estado of ['revisada', 'en-revision', 'anulada'] as const) assert.ok(estados.includes(estado), estado);
  assert.equal(estados.filter(x => x === 'anulada').length, 1);
  assert.equal(estadoCalidad(e.recibos.find(r => !r.pasos[2].fecha)!.id, e), null, 'sin tres firmas no hay revisión');
  assert.ok(porRevisar('jefatura', e).length > 0);
  assert.ok(porRevisar('jefatura', e).every((r: { id: string }) => estadoCalidad(r.id, e) === 'en-revision'));
});

test('calidad: solo la jefatura del área la registra; anular exige motivo y no se revisa dos veces', () => {
  const e = inicial();
  const id = porRevisar('jefatura', e)[0].id;
  rechaza(e, { tipo: 'revisarCalidad', actor: gabriel, reciboId: id, resultado: 'revisada' });
  rechaza(e, { tipo: 'revisarCalidad', actor: eliana, reciboId: id, resultado: 'revisada' });
  rechaza(e, { tipo: 'revisarCalidad', actor: jefatura, reciboId: id, resultado: 'anulada' });
  rechaza(e, { tipo: 'revisarCalidad', actor: jefatura, reciboId: id, resultado: 'anulada', motivo: '   ' });
  rechaza(e, { tipo: 'revisarCalidad', actor: jefatura, reciboId: e.recibos.find(r => !r.pasos[2].fecha)!.id, resultado: 'revisada' });
  const revisada = aplicar(e, { tipo: 'revisarCalidad', actor: jefatura, reciboId: id, resultado: 'revisada' });
  assert.equal(estadoCalidad(id, revisada), 'revisada');
  assert.equal(revisada.calidad[id].por, 'jefatura');
  rechaza(revisada, { tipo: 'revisarCalidad', actor: jefatura, reciboId: id, resultado: 'anulada', motivo: 'Otro motivo.' });
});

test('calidad: anular saca la autorización, recalcula etapa y medallas, y conserva las tres firmas', () => {
  let e = inicial();
  // Eliana: Inicia y Puedo validados. Se anula Puedo.
  const puedo = e.recibos.find(r => r.alumnoId === 'alumno-1' && r.programa === 'Puedo' && r.pasos[2].fecha)!;
  assert.equal(lugarDe('alumno-1', e), 'Inicia y Puedo');
  assert.ok(pasesActuales(e).some((p: { reciboId: string }) => p.reciboId === puedo.id));
  if (estadoCalidad(puedo.id, e) !== 'en-revision') e = { ...e, calidad: { ...e.calidad, [puedo.id]: { estado: 'en-revision' } } };
  const antes = cifraArea(e, 'Transporte', hoy);
  const anulada = aplicar(e, { tipo: 'revisarCalidad', actor: jefatura, reciboId: puedo.id, resultado: 'anulada', motivo: 'La práctica se registró sin la etapa teórica completa.' });
  assert.equal(estadoCalidad(puedo.id, anulada), 'anulada');
  assert.equal(anulada.calidad[puedo.id].motivo, 'La práctica se registró sin la etapa teórica completa.');
  assert.ok(!pasesActuales(anulada).some((p: { reciboId: string }) => p.reciboId === puedo.id), 'la autorización deja de estar vigente');
  assert.equal(lugarDe('alumno-1', anulada), 'Inicia', 'los programas se recalculan');
  assert.ok(!habilidades('alumno-1', anulada).desbloqueadas.some((m: { reciboId: string }) => m.reciboId === puedo.id), 'la medalla sale');
  assert.equal(anulada.recibos.find(r => r.id === puedo.id)!.pasos.filter(p => p.fecha).length, 3, 'las tres firmas siguen');
  assert.ok(anulada.hechos.some(h => h.tipo === 'anulada' && h.ref === puedo.id && h.por === 'jefatura'), 'el historial suma quién anuló');
  assert.equal(eleg('alumno-1', anulada).elegible, false);
  assert.equal(cifraArea(anulada, 'Transporte', hoy).alDia, antes.alDia, 'Eliana sigue con Inicia vigente: la cifra del área no cambia');
});

test('calidad: validar en la app deja el certificado en revisión', () => {
  const e = inicial();
  const porValidar = e.recibos.find(r => r.pasos[1].fecha && !r.pasos[2].fecha)!;
  const validado = aplicar(e, { tipo: 'validar', actor: jefatura, reciboId: porValidar.id });
  assert.equal(estadoCalidad(porValidar.id, validado), 'en-revision');
  assert.ok(porRevisar('jefatura', validado).some((r: { id: string }) => r.id === porValidar.id));
});

// ── Elegibilidad y beneficios ───────────────────────────────────────
test('beneficios del operador: cada condición, cumplida y no cumplida', () => {
  const e = inicial();
  const deEliana = eleg('alumno-1', e);
  assert.equal(deEliana.elegible, false);
  assert.ok(deEliana.falta.length >= 2 && deEliana.cumple.length >= 1, 'dice qué cumple y qué le falta');
  // Eliana queda elegible al confirmar la lectura y pedir la renovación (índice de 80 o más).
  let alDiaE = aplicar(e, { tipo: 'abrirDocumento', actor: eliana, id: 'freno-servicio' });
  alDiaE = aplicar(alDiaE, { tipo: 'confirmarLectura', actor: eliana, id: 'freno-servicio' });
  const pase = pasesActuales(alDiaE).find((p: { personaId: string; vence: string }) => p.personaId === 'alumno-1' && p.vence < '2027-01-01')!;
  alDiaE = aplicar(alDiaE, { tipo: 'renovar', actor: eliana, reciboId: pase.reciboId });
  assert.ok((indiceCumplimiento('alumno-1', alDiaE).total ?? 0) >= 80);
  assert.deepEqual(eleg('alumno-1', alDiaE), { elegible: true, cumple: eleg('alumno-1', alDiaE).cumple, falta: [] });
  // Sin autorizaciones, con una vencida, con una anulada o sin índice: no elegible.
  const sinAutorizacion = T.find(p => !pasesActuales(e).some((x: { personaId: string }) => x.personaId === p.id))!;
  assert.equal(eleg(sinAutorizacion.id, e).elegible, false);
  const vencida = T.find(p => pasesActuales(e).some((x: { personaId: string; vence: string }) => x.personaId === p.id && x.vence < '2026-12-07'))!;
  assert.equal(eleg(vencida.id, e).elegible, false);
  assert.ok(eleg(vencida.id, e).falta.some((f: string) => /Renovar/.test(f)));
  const anulada = e.recibos.find(r => estadoCalidad(r.id, e) === 'anulada')!;
  assert.equal(eleg(anulada.alumnoId, e).elegible, false);
  // La persona de Carguío que no tiene ninguna autorización: sin índice.
  const deOtraArea = personasV2.find((p: P) => p.rol === 'operador' && p.area === 'Carguío' && !pasesActuales(e).some((x: { personaId: string }) => x.personaId === p.id))!;
  assert.equal(indiceCumplimiento(deOtraArea.id, e).total, null);
  assert.equal(eleg(deOtraArea.id, e).elegible, false, 'sin índice no es elegible');
});

test('beneficios del instructor, de la jefatura y del grupo', () => {
  const e = inicial();
  assert.equal(elegibilidad('jefatura', e, hoy), null, 'la jefatura no tiene elegibilidad');
  const deGabriel = eleg('instructor', e);
  assert.equal(typeof deGabriel.elegible, 'boolean');
  assert.equal(deGabriel.cumple.length + deGabriel.falta.length, 4, 'cuatro condiciones');
  const de4 = instructorDe(T[3].id, e);
  assert.equal(eleg(de4, e).elegible, false, 'tiene una certificación anulada');
  assert.ok(eleg(de4, e).falta.some((f: string) => /anulad/.test(f)));
  assert.equal(grupoEleg('Perforación', 3, { ...e, asignados: {} })?.elegible ?? false, false);
  assert.equal(grupoEleg('Transporte', 1, e)!.total, 6);
  assert.equal(grupoEleg('Transporte', 1, e)!.elegible, false, 'con una persona no elegible, el grupo no lo es');
});

// ── Guía y bienvenida ─────────────────────────────────
test('bienvenida: se pregunta una vez por persona y se guarda tras recargar', () => {
  let e = inicial();
  assert.equal(preguntaPrimeraVez('alumno-1', e), true);
  assert.equal(muestraBienvenida('alumno-1', e), false, 'antes de responder no hay bienvenida');
  e = aplicar(e, { tipo: 'responderPrimeraVez', actor: eliana, valor: 'si' });
  assert.equal(preguntaPrimeraVez('alumno-1', e), false);
  assert.equal(muestraBienvenida('alumno-1', e), true);
  assert.equal(preguntaPrimeraVez('instructor', e), true, 'es por persona');
  rechaza(e, { tipo: 'responderPrimeraVez', actor: eliana, valor: 'no' });
  const recargado = restaurar(serializar(e));
  assert.equal(muestraBienvenida('alumno-1', recargado), true);
  e = aplicar(e, { tipo: 'cerrarBienvenida', actor: eliana });
  assert.equal(muestraBienvenida('alumno-1', restaurar(serializar(e))), false);
  // El tutorial se puede volver a ver desde la Guía.
  const otraVez = aplicar(e, { tipo: 'verBienvenida', actor: eliana });
  assert.equal(muestraBienvenida('alumno-1', otraVez), true);
  assert.equal(preguntaPrimeraVez('alumno-1', otraVez), false, 'no se vuelve a preguntar');
  const no = aplicar(inicial(), { tipo: 'responderPrimeraVez', actor: gabriel, valor: 'no' });
  assert.equal(muestraBienvenida('instructor', no), false);
  for (const rol of ['operador', 'instructor', 'jefatura'] as const) {
    const pasos = pasosBienvenida(rol);
    assert.equal(pasos.length, 3);
    assert.deepEqual(pasos.map((p: { ancla: string }) => p.ancla), ['titulo', 'protagonista', 'accion']);
  }
  assert.deepEqual(Object.keys(AYUDAS).sort(), ['brecha', 'certificado', 'etapa', 'indice', 'validar']);
});

test('guía: tres entradas por rol al empezar y una más por cada hecho de la tabla', () => {
  const e = inicial();
  const titulos = (id: string, estado: EstadoMaqueta): string[] => entradasGuia(id, estado).filter((x: { disponible: boolean }) => x.disponible).map((x: { titulo: string }) => x.titulo);
  assert.deepEqual(titulos('alumno-1', e), ['Qué es esta app', 'Tu ruta', 'A quién acudir']);
  assert.deepEqual(titulos('instructor', e), ['Qué es esta app', 'Tu grupo', 'Publicar un documento']);
  assert.deepEqual(titulos('jefatura', e), ['Qué es esta app', 'La señal del día', 'Tu equipo']);
  for (const id of ['alumno-1', 'instructor', 'jefatura']) for (const entrada of entradasGuia(id, e)) assert.ok(rutaValida(entrada.destino), entrada.titulo);
  // Operador.
  let o = aplicar(e, { tipo: 'pedir', actor: eliana, programa: 'Más', equipo: 'CAEX serie E', tema: 'Evaluación en CAEX serie E' });
  assert.ok(titulos('alumno-1', o).includes('Cómo sigue tu solicitud'));
  o = aplicar(aplicar(o, { tipo: 'abrirDocumento', actor: eliana, id: 'freno-servicio' }), { tipo: 'confirmarLectura', actor: eliana, id: 'freno-servicio' });
  assert.ok(titulos('alumno-1', o).includes('Para qué confirmas una lectura'));
  o = aplicar(o, { tipo: 'evaluarInstructor', actor: eliana, calificacion: 6.5, anotacion: 'Explicó con calma.' });
  assert.ok(titulos('alumno-1', o).includes('Tu evaluación al instructor'));
  const certificado = e.recibos.find(r => r.alumnoId === 'alumno-1' && r.pasos[2].fecha)!.id;
  const trabajo = JSON.stringify({ ...o, descargas: 0, hechos: 0, reloj: 0 });
  o = aplicar(o, { tipo: 'registrarDescarga', actor: eliana, reciboId: certificado });
  assert.ok(titulos('alumno-1', o).includes('Llevar tu certificado fuera de la app'));
  assert.equal(JSON.stringify({ ...o, descargas: 0, hechos: 0, reloj: 0 }), trabajo, 'registrar una descarga no cambia ningún dato de trabajo');
  rechaza(o, { tipo: 'registrarDescarga', actor: op(1), reciboId: certificado });
  assert.ok(!titulos('alumno-1', o).includes('Qué acredita tu certificado'), 'todavía no recibe una validación en la app');
  // Instructor y jefatura: certificar, validar, revisar calidad, revisar una señal.
  const id = o.solicitudes.find(s => s.recibo.alumnoId === 'alumno-1' && s.recibo.programa === 'Más')!.recibo.id;
  let c = aplicar(o, { tipo: 'responderSolicitud', actor: gabriel, reciboId: id, decision: 'aceptada' });
  for (const etapa of ['teorica', 'practica'] as const) for (let paso = 1; paso <= 5; paso++) c = aplicar(c, { tipo: 'completarPasoEtapa', actor: gabriel, reciboId: id, etapa, paso });
  c = aplicar(c, { tipo: 'certificar', actor: gabriel, reciboId: id });
  assert.ok(titulos('instructor', c).includes('Qué firmas al certificar'));
  const devuelta = aplicar(c, { tipo: 'devolver', actor: jefatura, reciboId: id, comentario: 'Falta el registro del turno.' });
  assert.ok(titulos('instructor', devuelta).includes('Cuando te devuelven un certificado'));
  c = aplicar(c, { tipo: 'validar', actor: jefatura, reciboId: id });
  assert.ok(titulos('jefatura', c).includes('Qué firmas al validar'));
  assert.ok(titulos('alumno-1', c).includes('Qué acredita tu certificado'));
  c = aplicar(c, { tipo: 'revisarCalidad', actor: jefatura, reciboId: id, resultado: 'revisada' });
  assert.ok(titulos('jefatura', c).includes('Revisión de calidad'));
  c = aplicar(c, { tipo: 'revisarSenal', actor: jefatura, senalId: (senalDelDia('jefatura', c, hoy) as S).id });
  assert.ok(titulos('jefatura', c).includes('Lo que te señalo'));
  const g = aplicar(e, { tipo: 'revisarSenal', actor: gabriel, senalId: (senalDelDia('instructor', e, hoy) as S).id });
  assert.ok(titulos('instructor', g).includes('Lo que te señalo'));
});

// ── Estado guardado ─────────────────────────────────────────────────
test('estado: una sesión de antes de la 9C se conserva con los campos nuevos vacíos; una lectura de anuncio no la invalida', () => {
  const e = inicial();
  const vieja: Record<string, unknown> = JSON.parse(serializar(e));
  for (const campo of ['hechos', 'calidad', 'primeraVez', 'bienvenidaCerrada', 'senalesRevisadas', 'descargas']) delete vieja[campo];
  (vieja.perfiles as { personaId: string; visibilidad: Record<string, string> }[]).find(p => p.personaId === 'alumno-1')!.visibilidad.domicilio = 'area';
  const restaurada = restaurar(JSON.stringify(vieja));
  assert.equal(restaurada.perfiles.find(p => p.personaId === 'alumno-1')!.visibilidad.domicilio, 'area', 'se conserva lo guardado');
  assert.deepEqual([restaurada.primeraVez, restaurada.senalesRevisadas, restaurada.descargas], [{}, {}, {}]);
  assert.ok(restaurada.hechos.length > 0 && Object.keys(restaurada.calidad).length > 0, 'los hechos y la revisión de partida se reconstruyen');
  let conAnuncio = aplicar(e, { tipo: 'publicarAnuncio', actor: jefatura, clase: 'Seguridad', texto: 'Neblina en la rampa norte.', destino: { tipo: 'todos' } });
  conAnuncio = aplicar(conAnuncio, { tipo: 'confirmarLectura', actor: eliana, id: conAnuncio.anuncios.at(-1)!.id });
  assert.equal(restaurar(serializar(conAnuncio)).anuncios.length, conAnuncio.anuncios.length, 'la sesión con un anuncio leído se conserva');
  assert.ok(e.anuncios.some(a => /Lo que firmas será revisado/.test(a.texto)), 'el anuncio fijo está desde el primer ingreso');
});

// ── Cifras, listas con nombre y «al día» ───────
test('listas con nombre: cada persona del área una vez, en orden de grupo y nombre', () => {
  const e = inicial();
  for (const lista of [personasPorEstacion(e, 'Transporte'), personasPorTramo(e, 'Transporte')]) {
    const todas = (Object.values(lista) as { id: string; nombre: string; grupo: number }[][]).flat();
    assert.equal(todas.length, 24);
    assert.equal(new Set(todas.map(p => p.id)).size, 24, 'nadie se repite');
    for (const grupo of Object.values(lista) as { nombre: string; grupo: number }[][]) {
      const orden = [...grupo].sort((a, b) => a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es'));
      assert.deepEqual(grupo.map(p => p.nombre), orden.map(p => p.nombre));
    }
  }
  assert.equal(cifraArea(e, 'Transporte', hoy).total, 24);
  assert.equal(cifraArea({ ...e, pases: [] }, 'Transporte', hoy).alDia, 0);
});

test('al día: cada rol lo está cuando no tiene nada que hacer él ahora; lo que espera a otra persona no lo quita', () => {
  const e = inicial();
  assert.equal(alDia('alumno-1', 'operador', e, hoy), false, 'tiene un documento por leer y una autorización por vencer');
  let o = aplicar(aplicar(e, { tipo: 'abrirDocumento', actor: eliana, id: 'freno-servicio' }), { tipo: 'confirmarLectura', actor: eliana, id: 'freno-servicio' });
  assert.equal(alDia('alumno-1', 'operador', o, hoy), false, 'todavía le falta renovar');
  const pase = pasesActuales(o).find((p: { personaId: string; vence: string }) => p.personaId === 'alumno-1' && p.vence < '2027-01-01')!;
  o = aplicar(o, { tipo: 'renovar', actor: eliana, reciboId: pase.reciboId });
  assert.equal(alDia('alumno-1', 'operador', o, hoy), false, 'dos personas mostraron interés en su necesidad: eso también espera por ella');
  o = { ...o, intereses: [], necesidades: o.necesidades.map(n => n.duenoId === 'alumno-1' ? { ...n, estado: 'abierta' as const } : n) };
  assert.equal(alDia('alumno-1', 'operador', o, hoy), true, 'la renovación está con su instructor: ella está al día');
  assert.equal(alDia('instructor', 'instructor', o, hoy), false, 'ahora el instructor tiene una solicitud por aceptar');
  assert.equal(alDia('jefatura', 'jefatura', e, hoy), false, 'tiene certificados por validar, revisiones y señales');
  assert.equal(alDia(T[2].id, 'operador', e, hoy), false, 'no confirmó la lectura del documento');
});

// ── Quién ve qué, con tres instructores ─────────────────────────────
test('permisos: el instructor ve el trabajo de sus alumnos y no el de los de otro instructor', () => {
  const e = inicial();
  assert.equal(veTrabajo(gabriel, 'alumno-1', e), true);
  assert.equal(veTrabajo(gabriel, T[2].id, e), false, 'el grupo 3 es de otro instructor');
  assert.equal(puedeAbrir(gabriel, 'alumno', T[2].id, e), false);
  const ajeno = e.recibos.find(r => r.alumnoId === T[2].id)!;
  assert.equal(puedeAbrir(gabriel, 'certificado', ajeno.id, e), false);
  assert.equal(puedeAbrir(jefatura, 'certificado', ajeno.id, e), true);
  const sinLeer = una('jefatura', 'documento-sin-leer', e).sujetoId;
  assert.equal(puedeAbrir(jefatura, 'documento', sinLeer, e), true, 'la jefatura abre un documento de su área');
  assert.equal(puedeAbrir(eliana, 'documento', sinLeer, e), false, 'no es de su grupo');
});

test('las otras tres áreas tienen datos de partida propios; ninguna queda en cero', () => {
  const e = estadoInicial();
  assert.deepEqual((['Carguío', 'Servicios', 'Perforación'] as const).map(a => { const c = cifraArea(e, a, FECHA_MAQUETA); return `${c.alDia} de ${c.total}`; }),
    ['3 de 4', '4 de 4', '2 de 4']);
  assert.deepEqual(cifraArea(e, 'Transporte', FECHA_MAQUETA), { alDia: 17, total: 24, porcentaje: 71 }, 'la cifra de Transporte no cambia');
});

// Visitante ciego: supo que le faltaba llegar a 80 y no qué hacer para subir.
test('lo que falta para el índice dice qué lo sube, con lo que la persona tiene pendiente', () => {
  const e = estadoInicial();
  const linea = elegibilidad('alumno-1', e, FECHA_MAQUETA)!.falta.find((f: string) => /índice de cumplimiento/.test(f))!;
  assert.match(linea, /hoy 50/);
  assert.match(linea, /Sube al /, 'dice cómo se sube');
  assert.match(linea, /confirmar tus lecturas/);
  assert.match(linea, /pedir la renovación/);
});

// Visitante ciego: no supo si «certificó 4 en 7 días» era un mérito o un motivo de revisión.
test('la señal de quien certifica rápido dice qué conviene mirar', () => {
  const e = estadoInicial();
  const senal = senalesPara('jefatura', e, FECHA_MAQUETA).find((x: { tipo: string }) => x.tipo === 'certifica-rapido')!;
  assert.match(senal.porQue, /El promedio de los instructores del área en ese lapso es 2/);
  assert.match(senal.porQue, /Conviene revisar/);
});

