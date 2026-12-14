import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { crearRecibo } from '../minera-fixtures.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar, devolver, historial, siguienteRol } from '../three-step.ts';
import {
  asignadosV2, cartasV2, cierresV2, desviosV2, evaluacionesInstructorV2, FECHA_MAQUETA,
  fichasV2, interesesV2, lecturasV2, materialesV2, necesidadesV2, observacionesV2,
  personasV2, recibosV2, vencimientosV2,
// @ts-expect-error Node runs the lab tests directly from TypeScript.
} from './datos.ts';

const f1 = '2026-11-01T15:00:00Z';
const f2 = '2026-11-02T15:00:00Z';
const f3 = '2026-11-03T15:00:00Z';
const base = crearRecibo('alumno-1', { programa: 'Más', tema: 'Evaluación', equipo: 'CAEX serie E' }, '101');
const pedido = avanzar(base, 'operador', f1);
const certificado = avanzar(pedido, 'instructor', f2);

test('devolver deja vacía la segunda firma, guarda su fecha y devuelve el turno al instructor', () => {
  const devuelto = devolver(certificado, 'Revisar el resultado', f3);
  assert.equal(devuelto.pasos[1].fecha, undefined);
  assert.deepEqual(devuelto.devoluciones, [{ fecha: f3, comentario: 'Revisar el resultado', firmaAnterior: f2 }]);
  assert.equal(siguienteRol(devuelto), 'instructor');
  assert.equal(certificado.pasos[1].fecha, f2);
});

test('devolver exige comentario y turno de jefatura', () => {
  for (const comentario of ['', '  ']) assert.throws(() => devolver(certificado, comentario, f3), /comentario/);
  assert.throws(() => devolver(pedido, 'Revisar', f3), /jefatura/);
});

test('historial conserva las firmas devueltas y agrega las nuevas en orden', () => {
  const nueva = '2026-11-04T15:00:00Z';
  const reemitido = avanzar(devolver(certificado, 'Revisar', f3), 'instructor', nueva);
  const eventos = historial(reemitido);
  assert.deepEqual(eventos.map(({ paso, fecha, devuelta }) => ({ paso, fecha, devuelta })), [
    { paso: 1, fecha: f1, devuelta: undefined },
    { paso: 2, fecha: f2, devuelta: { fecha: f3, comentario: 'Revisar' } },
    { paso: 2, fecha: nueva, devuelta: undefined },
  ]);
  assert.equal(historial(devolver(reemitido, 'Revisar fecha', '2026-11-05T15:00:00Z')).filter(evento => evento.devuelta).length, 2);
});

test('avanzar dos veces seguidas con el mismo rol lanza en la segunda', () => {
  assert.throws(() => avanzar(pedido, 'operador', f2));
});

test('los datos cubren áreas, estados, privacidad y recorrido de partida', () => {
  const operadores = personasV2.filter(p => p.rol === 'operador');
  assert.equal(operadores.length, 36);
  // 36 operadores, la jefatura y seis instructores: tres en Transporte y uno por cada otra área.
  assert.equal(new Set(personasV2.map(p => p.rut)).size, 46);
  for (const { rut } of personasV2) {
    const [cuerpo, dv] = rut.replaceAll('.', '').split('-');
    const suma = [...cuerpo].reverse().reduce((total, cifra, i) => total + Number(cifra) * (2 + i % 6), 0);
    assert.equal(dv, '0123456789K'[(11 - suma % 11) % 11]);
  }
  for (const grupo of [1, 2, 3, 4]) assert.equal(operadores.filter(p => p.area === 'Transporte' && p.grupo === grupo).length, 6);
  for (const [area, cargo] of [['Transporte', 'camión de extracción'], ['Carguío', 'paler'], ['Perforación', 'perforadora'], ['Servicios', 'equipo de servicio']]) {
    const personas = operadores.filter(p => p.area === area);
    assert.equal(personas.length, area === 'Transporte' ? 24 : 4);
    assert.ok(personas.every(p => p.cargo.toLowerCase().includes(cargo)));
  }
  assert.deepEqual(personasV2.filter(p => p.rol !== 'operador').map(p => [p.rol, p.area]), [['instructor', 'Transporte'], ['jefatura', 'Transporte'], ['instructor', 'Transporte'], ['instructor', 'Transporte'],
    ['instructor', 'Carguío'], ['instructor', 'Servicios'], ['instructor', 'Perforación'],
    ['jefatura', 'Carguío'], ['jefatura', 'Servicios'], ['jefatura', 'Perforación']]);
  for (const persona of operadores) {
    const ficha = fichasV2.find(f => f.personaId === persona.id);
    assert.ok(ficha?.domicilio && ficha.historia && ficha.cv.length && ficha.estudios.length);
    assert.equal(ficha.documentos.length, 3);
  }
  assert.equal(Object.keys(asignadosV2).length, 30);
  assert.ok(evaluacionesInstructorV2.length >= 4);
  // El promedio de Gabriel; los otros dos instructores de Transporte tienen sus propias evaluaciones.
  const deGabriel = evaluacionesInstructorV2.filter(e => e.instructorId === 'instructor');
  assert.equal(deGabriel.reduce((suma, e) => suma + e.calificacion, 0) / deGabriel.length, 6.6);
  assert.deepEqual(observacionesV2.map(o => o.tipo), ['Cambios', 'Nuevas ideas', 'Alerta de entrenamiento']);
  assert.ok(recibosV2.filter(r => siguienteRol(r) === 'jefatura').length >= 3);
  const eliana = recibosV2.filter(r => r.alumnoId === 'alumno-1' && siguienteRol(r) === null);
  assert.equal(personasV2.find(p => p.id === 'alumno-1')?.nombre, 'Eliana Brumaclara');
  assert.deepEqual(eliana.map(r => [r.programa, r.equipo]), [['Inicia', 'CAEX serie E'], ['Puedo', 'CAEX serie E']]);
  assert.equal(vencimientosV2[eliana[1].id], '2026-12-23');
  assert.equal((Date.parse('2026-12-23T15:00:00Z') - Date.parse(FECHA_MAQUETA)) / 86_400_000, 16);
  const dias = Object.values(vencimientosV2).map(v => Math.round((Date.parse(v) - Date.parse(FECHA_MAQUETA)) / 86_400_000));
  assert.ok(dias.some(d => d < 0) && dias.some(d => d >= 0 && d <= 30) && dias.some(d => d > 30));
  assert.deepEqual(desviosV2.map(d => d.estado), ['recibido', 'en revisión', 'cerrado']);
  assert.ok(cartasV2.some(c => c.de === 'instructor' && c.para === 'alumno-1'));
  const necesidad = necesidadesV2.find(n => n.titulo === 'Reforzar la práctica de frenado en CAEX serie E');
  assert.equal(necesidad?.duenoId, 'alumno-1');
  assert.equal(interesesV2.filter(i => i.necesidadId === necesidad?.id).length, 2);
  assert.ok(necesidadesV2.some(n => n.estado === 'vencida' && Date.parse(n.vence) < Date.parse(FECHA_MAQUETA)));
  assert.equal(operadores.filter(p => p.area === 'Transporte' && !recibosV2.some(r => r.alumnoId === p.id && vencimientosV2[r.id])).length, 3);
  assert.ok(cierresV2.some(c => c.motivo === 'Se reprogramó'));
  assert.equal(materialesV2.length, 2);
  assert.equal(lecturasV2['freno-servicio'].length, 18);
});
