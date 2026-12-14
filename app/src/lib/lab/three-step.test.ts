import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
// @ts-expect-error Node runs these TypeScript files directly.
import * as fixtures from './minera-fixtures.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { avanzar, completo, credencialesDe, siguienteRol } from './three-step.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { decidirSolicitud, reciboAceptado } from './solicitud.ts';

const { personas, recibosIniciales } = fixtures;
const [terminado, certificado, pedido] = recibosIniciales;
const fecha = '2026-11-26T15:00:00Z';

test('solo la aceptación deja entrar una solicitud a la cadena de firmas', () => {
  const recibo = fixtures.crearRecibo(fixtures.operador.id, fixtures.instruccionPorAlumno[fixtures.operador.id], '010');
  const solicitud = { recibo, fecha };
  assert.equal(reciboAceptado(solicitud), undefined);
  assert.throws(() => decidirSolicitud(solicitud, 'rechazada', '  '), /motivo/);
  const rechazada = decidirSolicitud(solicitud, 'rechazada', '  Falta la práctica. ');
  assert.deepEqual(rechazada.decision, { estado: 'rechazada', motivo: 'Falta la práctica.' });
  assert.equal(reciboAceptado(rechazada), undefined);
  assert.throws(() => decidirSolicitud(rechazada, 'aceptada'), /respondida/);
  const aceptada = decidirSolicitud(solicitud, 'aceptada', '  Revisaremos en terreno. ');
  assert.deepEqual(aceptada.decision, { estado: 'aceptada', comentario: 'Revisaremos en terreno.' });
  const firmado = reciboAceptado(aceptada);
  assert.ok(firmado);
  assert.equal(firmado.pasos[0].fecha, fecha);
  assert.equal(siguienteRol(firmado), 'instructor');
  assert.equal(recibo.pasos[0].fecha, undefined);
});

test('cada estado indica a quién le toca firmar', () => {
  assert.equal(siguienteRol(pedido), 'instructor');
  assert.equal(siguienteRol(certificado), 'jefatura');
  assert.equal(siguienteRol(terminado), null);
});

test('los roles fuera de turno no pueden firmar', () => {
  assert.throws(() => avanzar(pedido, 'jefatura', fecha), /No le toca a jefatura/);
  assert.throws(() => avanzar(pedido, 'operador', fecha), /No le toca a operador/);
  assert.throws(() => avanzar(terminado, 'jefatura', fecha), /No le toca a jefatura/);
});

test('las firmas devuelven copias y la credencial aparece al completar', () => {
  const original = structuredClone(pedido);
  const segundo = avanzar(pedido, 'instructor', fecha);
  assert.deepEqual(pedido, original);
  assert.equal(completo(segundo), false);
  assert.deepEqual(credencialesDe(pedido.alumnoId, [segundo]), []);
  const tercero = avanzar(segundo, 'jefatura', fecha);
  assert.equal(completo(tercero), true);
  assert.deepEqual(credencialesDe(pedido.alumnoId, [tercero]), [
    { equipo: pedido.equipo, programa: pedido.programa, reciboId: pedido.id },
  ]);
  assert.deepEqual(credencialesDe('otra-persona', [tercero]), []);
});

test('la maqueta inicial vuelve a los mismos tres recibos y credenciales', () => {
  const estado = [...recibosIniciales];
  const iniciales = credencialesDe(certificado.alumnoId, estado);
  estado[1] = avanzar(certificado, 'jefatura', fecha);
  assert.equal(credencialesDe(certificado.alumnoId, estado).length, iniciales.length + 1);
  assert.deepEqual(credencialesDe(certificado.alumnoId, recibosIniciales), iniciales);
  assert.equal(recibosIniciales.length, 3);
  assert.deepEqual(recibosIniciales.map(siguienteRol), [null, 'jefatura', 'instructor']);
  assert.equal(terminado.tema, 'Freno de servicio ante sobrevelocidad');
  assert.equal(terminado.equipo, 'CAEX');
  assert.equal(terminado.programa, 'Puedo');
});

test('personas ficticias y RUT verificables', () => {
  const operadores = personas.filter(({ rol }) => rol === 'operador');
  assert.equal(operadores.length, 8);
  assert.equal(personas.filter(({ rol }) => rol === 'instructor').length, 1);
  assert.equal(personas.filter(({ rol }) => rol === 'jefatura').length, 1);
  assert.deepEqual([...new Set(operadores.map(({ area }) => area))].sort(),
    ['Carguío', 'Perforación', 'Servicios', 'Transporte']);
  assert.equal(new Set(personas.map(({ rut }) => rut)).size, personas.length);
  for (const { rut } of personas) {
    assert.match(rut, /^\d{1,2}\.\d{3}\.\d{3}-[\dK]$/);
    const [cuerpo, dv] = rut.replaceAll('.', '').split('-');
    const suma = [...cuerpo].reverse().reduce((total, digit, i) => total + Number(digit) * (2 + i % 6), 0);
    assert.equal(dv, '0123456789K'[(11 - suma % 11) % 11]);
  }
  const texto = JSON.stringify(fixtures).toLowerCase();
  assert.doesNotMatch(texto, /domicilio/);
  // Real organisations and people are kept out of the fixtures, and out of this file too: the guard
  // compares hashes of every substring with the hashes of the forbidden names instead of spelling them.
  const prohibidos = new Map([[5, '81879425e3a10a5dbbc1dfb60afc18606d32744d694716df1280cf698ec8f6b7'],
    [11, '534f51ea01121af25747ffc895457ff5d484daee7a9b12098813d9ce31a67791'], [6, '9db294ff65c639666794a448eb2eebe01dd1f3c2a961a2e16929e5fcd9c33092']]);
  for (const [largo, huella] of prohibidos) {
    for (let i = 0; i + largo <= texto.length; i++) {
      assert.notEqual(createHash('sha256').update(texto.slice(i, i + largo)).digest('hex'), huella);
    }
  }
});
