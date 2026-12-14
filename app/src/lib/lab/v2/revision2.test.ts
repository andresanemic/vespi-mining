// Segunda vuelta de revisión: código, autoría y visitante ciego.
// Cada prueba reproduce un defecto que alguno de los tres encontró. El patrón común: una regla bien escrita en un
// módulo que otra pieza no consultaba.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA as hoy, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial, reducir } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alDia, alumnosConPendiente, pasesActuales, pendientes, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { desviosVisibles, documentosVisibles, puedeAbrir } from './permisos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { porRevisar } from './calidad.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { certificacionesDe, senalesPara } from './senales.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosDe } from './tramite.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { conteoPorPrograma, lugarDe } from './camino.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { textoHojaTarjeta } from './tarjeta.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { siguienteRol } from '../three-step.ts';
import type { Accion } from './estado';
import type { Actor, EstadoMaqueta } from './tipos';

type P = { id: string; rol: string; area: string; nombre: string };
const eliana: Actor = { rol: 'operador', personaId: 'alumno-1' };
const gabriel: Actor = { rol: 'instructor', personaId: 'instructor' };
const jefa: Actor = { rol: 'jefatura', personaId: 'jefatura' };
const ok = (e: EstadoMaqueta, a: Accion): EstadoMaqueta => { const r = reducir(e, a); if (r.error) throw new Error(`${a.tipo}: ${r.error}`); return r.estado; };
const area = (id: string) => personasV2.find((p: P) => p.id === id)?.area;

test('la jefatura no abre por URL la ficha de una persona de otra área', () => {
  const e = estadoInicial();
  const ajena = personasV2.find((p: P) => p.rol === 'operador' && p.area !== 'Transporte')!;
  assert.equal(puedeAbrir(jefa, 'persona', ajena.id, e), false);
  assert.equal(puedeAbrir(jefa, 'persona', 'alumno-1', e), true);
  assert.equal(puedeAbrir(jefa, 'persona', 'no-existe', e), false);
  assert.equal(puedeAbrir(gabriel, 'persona', 'alumno-1', e), false, 'la ficha de Equipo es de la jefatura');
});

test('la lista de documentos del instructor trae solo los que su hoja le deja abrir', () => {
  const e = estadoInicial();
  const suyos = documentosVisibles(gabriel, e);
  assert.ok(suyos.length > 0);
  for (const m of suyos) assert.equal(puedeAbrir(gabriel, 'documento', m.id, e), true, m.id);
  assert.equal(suyos.some((m: { id: string }) => m.id === 'calendario-diciembre'), false, 'el calendario del grupo 3 es de otro instructor');
});

test('el instructor ve solo los desvíos de sus alumnos: la lista usa la regla del reductor', () => {
  const e = estadoInicial();
  const alumnos = new Set(alumnosDe('instructor', e).map((p: P) => p.id));
  const visibles = desviosVisibles(gabriel, e);
  for (const d of visibles) assert.ok(alumnos.has(d.operadorId), d.id);
  for (const d of visibles) assert.equal(reducir(e, { tipo: 'moverDesvio', actor: gabriel, id: d.id, estado: d.estado === 'recibido' ? 'en revisión' : 'cerrado' }).error ?? undefined, undefined, d.id);
  assert.ok(e.desvios.length > visibles.length, 'los datos de partida traen al menos un desvío ajeno');
});

test('«al día» se decide en un solo lugar: la jefatura con señales y el instructor con alumnos con pendientes no lo están', () => {
  let e = estadoInicial();
  for (const r of e.recibos.filter(r => siguienteRol(r) === 'jefatura' && !e.cierres.some(c => c.reciboId === r.id) && area(r.alumnoId) === 'Transporte')) e = ok(e, { tipo: 'validar', actor: jefa, reciboId: r.id });
  for (const r of porRevisar('jefatura', e)) e = ok(e, { tipo: 'revisarCalidad', actor: jefa, reciboId: r.id, resultado: 'revisada' });
  assert.ok(senalesPara('jefatura', e, hoy).length > 0, 'quedan señales');
  assert.equal(alDia('jefatura', 'jefatura', e, hoy), false, 'con señales sin revisar el área no está al día');

  let i = estadoInicial();
  for (const r of i.recibos.filter(r => r.pasos[1].personaId === 'instructor' && siguienteRol(r) === 'instructor' && !i.cierres.some(c => c.reciboId === r.id))) {
    const et = i.etapas[r.id] ?? { teorica: 0, practica: 0 };
    for (let p = et.teorica + 1; p <= 5; p++) i = ok(i, { tipo: 'completarPasoEtapa', actor: gabriel, reciboId: r.id, etapa: 'teorica', paso: p });
    for (let p = et.practica + 1; p <= 5; p++) i = ok(i, { tipo: 'completarPasoEtapa', actor: gabriel, reciboId: r.id, etapa: 'practica', paso: p });
    if (i.brechas[r.id] && !i.brechas[r.id].cerrada) i = ok(i, { tipo: 'cerrarBrecha', actor: gabriel, reciboId: r.id });
    i = ok(i, { tipo: 'certificar', actor: gabriel, reciboId: r.id });
  }
  for (const s of i.solicitudes.filter(s => !s.decision && s.recibo.pasos[1].personaId === 'instructor')) i = ok(i, { tipo: 'responderSolicitud', actor: gabriel, reciboId: s.recibo.id, decision: 'aceptada' });
  assert.ok(alumnosConPendiente(i, 'instructor').length > 0, 'quedan alumnos con algo pendiente');
  assert.equal(alDia('instructor', 'instructor', i, hoy), false, 'con alumnos con pendientes el grupo no está al día');
});

function elianaAlDia(): EstadoMaqueta {
  let e = estadoInicial();
  e = ok(e, { tipo: 'abrirDocumento', actor: eliana, id: 'freno-servicio' });
  e = ok(e, { tipo: 'confirmarLectura', actor: eliana, id: 'freno-servicio' });
  for (const p of pasesActuales(e).filter((p: { personaId: string; vence: string }) => p.personaId === 'alumno-1' && vigencia(p.vence, hoy).estado !== 'vigente')) e = ok(e, { tipo: 'renovar', actor: eliana, reciboId: p.reciboId });
  return e;
}

test('elegir a una persona quita el pendiente de interesados: la necesidad ya espera a la otra persona (visitantes Astra y Sonnet)', () => {
  let e = elianaAlDia();
  const propia = e.necesidades.find(n => n.duenoId === 'alumno-1' && n.estado === 'con interesados')!;
  assert.ok(pendientes(e, 'operador', 'alumno-1').some((f: { destino: string }) => f.destino === 'necesidad:' + propia.id), 'antes de elegir, el interés es un pendiente');
  const interes = e.intereses.find(i => i.necesidadId === propia.id && !i.descartado)!;
  e = ok(e, { tipo: 'elegir', actor: eliana, id: propia.id, elegidoId: interes.personaId, que: 'Practicar frenado', cuando: 'Jueves, turno A', revision: 'Viernes' });
  assert.equal(pendientes(e, 'operador', 'alumno-1').some((f: { destino: string }) => f.destino === 'necesidad:' + propia.id), false, 'con el acuerdo enviado ya no es pendiente suyo');
  assert.equal(alDia('alumno-1', 'operador', e, hoy), true);
});

test('una respuesta del instructor es pendiente hasta que la persona la ve, y después vuelve a estar al día', () => {
  let e = elianaAlDia();
  e = ok(e, { tipo: 'cerrarNecesidad', actor: eliana, id: e.necesidades.find(n => n.duenoId === 'alumno-1')!.id, motivo: 'Otro' });
  assert.equal(alDia('alumno-1', 'operador', e, hoy), true);
  e = ok(e, { tipo: 'enviarMensaje', actor: eliana, clase: 'duda personal', texto: 'Hola' });
  e = ok(e, { tipo: 'responderMensaje', actor: gabriel, id: e.mensajes.at(-1)!.id, texto: 'Respuesta' });
  assert.equal(alDia('alumno-1', 'operador', e, hoy), false, 'hay una respuesta sin ver');
  e = ok(e, { tipo: 'verRespuestas', actor: eliana });
  assert.equal(pendientes(e, 'operador', 'alumno-1').some((f: { clave: string }) => f.clave === 'respuestas'), false);
  assert.equal(alDia('alumno-1', 'operador', e, hoy), true);
  assert.equal(reducir(e, { tipo: 'verRespuestas', actor: gabriel }).error !== undefined, true, 'solo el operador marca sus respuestas');
});

test('un certificado anulado no se puede destacar y deja de estar destacado', () => {
  let e = estadoInicial();
  const id = 'certificado-002';
  e = ok(e, { tipo: 'destacar', actor: eliana, reciboId: id, activa: true });
  e = ok(e, { tipo: 'revisarCalidad', actor: jefa, reciboId: id, resultado: 'anulada', motivo: 'Prueba' });
  assert.equal(e.perfiles.find(p => p.personaId === 'alumno-1')!.destacadas.includes(id), false, 'al anular sale de las destacadas');
  assert.ok(reducir(e, { tipo: 'destacar', actor: eliana, reciboId: id, activa: true }).error, 'no se destaca una autorización anulada');
});

test('descargar un certificado queda registrado por la pantalla, no solo por la prueba: la acción existe y es idempotente', () => {
  let e = estadoInicial();
  e = ok(e, { tipo: 'registrarDescarga', actor: eliana, reciboId: 'certificado-001' });
  const una = JSON.stringify(e.descargas);
  e = ok(e, { tipo: 'registrarDescarga', actor: eliana, reciboId: 'certificado-001' });
  assert.equal(JSON.stringify(e.descargas), una);
});

test('el conteo por programa suma a todas las personas: quien no tiene certificado aparece aparte (autoría 9, visitante 1)', () => {
  const e = estadoInicial();
  const alumnos = alumnosDe('instructor', e).map((p: P) => p.id);
  const { porPrograma, sinPrograma } = conteoPorPrograma(alumnos, e, 'ruta');
  assert.equal(porPrograma.reduce((s: number, n: number) => s + n, 0) + sinPrograma, alumnos.length);
  const tipo = conteoPorPrograma(alumnos, e, 'tipo');
  assert.ok(tipo.porPrograma.reduce((s: number, n: number) => s + n, 0) >= alumnos.length - tipo.sinPrograma, 'por tipo, una persona cuenta en cada programa que tiene');
});

test('nadie «va en» un programa más alto que los que tiene certificados: el lugar sale de sus certificados', () => {
  const e = estadoInicial();
  for (const p of personasV2.filter((p: P) => p.rol === 'operador')) {
    const lugar: string = lugarDe(p.id, e);
    const certificados = new Set(e.recibos.filter(r => r.alumnoId === p.id && r.pasos[2].fecha && !e.cierres.some(c => c.reciboId === r.id) && e.calidad[r.id]?.estado !== 'anulada').map(r => r.programa));
    assert.doesNotMatch(lugar, /Va en |Empieza en |etapa/, `${p.nombre}: de otra persona no se dice dónde «va»`);
    if (!certificados.size) assert.equal(lugar, 'Aún sin programas');
    else for (const programa of certificados) assert.ok(lugar.includes(programa), `${p.nombre}: «${lugar}» no nombra ${programa}`);
  }
});

test('una persona no tiene dos autorizaciones vigentes del mismo equipo con vencimientos distintos', () => {
  const e = estadoInicial();
  for (const p of personasV2.filter((p: P) => p.rol === 'operador')) {
    const equipos = pasesActuales(e).filter((x: { personaId: string }) => x.personaId === p.id).map((x: { reciboId: string }) => e.recibos.find(r => r.id === x.reciboId)!.equipo);
    assert.equal(new Set(equipos).size, equipos.length, `${p.nombre}: ${equipos.join(', ')}`);
  }
});

test('los nombres de pila no se repiten entre las personas que una misma pantalla lista (visitante 3)', () => {
  const nombres = personasV2.map((p: P) => p.nombre.split(' ')[0]);
  const repetidos = nombres.filter((n: string, i: number) => nombres.indexOf(n) !== i);
  assert.deepEqual([...new Set(repetidos)], []);
});

test('la tercera firma de cada certificado es de la jefatura del área de la persona', () => {
  const e = estadoInicial();
  for (const r of e.recibos) assert.equal(area(r.pasos[2].personaId), area(r.alumnoId), r.id);
});

test('la hoja previa a descargar la tarjeta dice lo que lleva esa tarjeta, según el rol y lo que está en privado', () => {
  const e = estadoInicial();
  assert.doesNotMatch(textoHojaTarjeta('instructor', e).join(' '), /etapa|medallas|programas/i, 'el instructor no tiene etapa ni medallas');
  assert.doesNotMatch(textoHojaTarjeta('jefatura', e).join(' '), /etapa|medallas|programas/i);
  assert.match(textoHojaTarjeta('alumno-1', e).join(' '), /nombre/);
});

// ── Confirmación de las correcciones ──
test('las certificaciones de un instructor se listan solo para la jefatura de su área', () => {
  const e = estadoInicial();
  for (const ajeno of ['instructor-carguio', 'instructor-servicios', 'instructor-perforacion']) {
    assert.deepEqual(certificacionesDe(ajeno, 'todas', e, hoy, jefa), [], ajeno + ': nada para la jefatura de Transporte');
  }
  const propias = certificacionesDe('instructor-4', 'recientes', e, hoy, jefa);
  assert.equal(propias.length, 4);
  for (const r of propias) assert.equal(area(r.alumnoId), 'Transporte');
  assert.deepEqual(certificacionesDe('instructor-4', 'todas', e, hoy, gabriel), [], 'solo la jefatura');
});

test('el cargo de cada persona concuerda con su nombre: nadie es «Operadora» con nombre de hombre ni al revés', () => {
  const mujeres = new Set(['Celia', 'Lina', 'Alba', 'Inés', 'Vera', 'Nadia', 'Sara', 'Luz', 'Rocío', 'Belén', 'Elisa', 'Gema', 'Julia', 'Lorena', 'Maite', 'Olga', 'Renata', 'Tania', 'Violeta', 'Eliana']);
  const hombres = new Set(['Teo', 'Ciro', 'Joel', 'León', 'Saúl', 'Bastián', 'Mateo', 'Nicolás', 'Tadeo', 'Amaru', 'Dante', 'Fabián', 'Iván', 'Kevin', 'Noel', 'Pablo', 'Simón', 'Ulises', 'Yago', 'Darío']);
  const malos: string[] = [];
  for (const p of personasV2.filter((p: P) => p.rol === 'operador') as (P & { cargo: string })[]) {
    const pila = p.nombre.split(' ')[0];
    const femenino = /^(Operadora|Palera)/.test(p.cargo);
    if ((mujeres.has(pila) && !femenino) || (hombres.has(pila) && femenino)) malos.push(`${p.nombre} · ${p.cargo}`);
  }
  assert.deepEqual(malos, []);
});
