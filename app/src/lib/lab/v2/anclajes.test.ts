import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial, reducir, type Accion } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { aplicarFirmada, cargarFirmas, esSembrado, guardarFirmas, preverPaso, queSigue, reiniciarFirmas, firmasVacias, CLAVE_FIRMAS, type Firmas } from './anclajes.ts';

const operadora = { rol: 'operador' as const, personaId: 'alumno-1' };
const instructor = { rol: 'instructor' as const, personaId: 'instructor' };
const pedir: Accion = { tipo: 'pedir', programa: 'Más', equipo: 'CAEX serie E', tema: 'Evaluación', actor: operadora };
const memoria = () => {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => { datos.set(k, v); }, removeItem: (k: string) => { datos.delete(k); } };
};

test('preverPaso names the certification and the date the request will have, without changing the state', () => {
  const estado = estadoInicial();
  const antes = JSON.stringify(estado);
  const previsto = preverPaso(estado, pedir, 'request');
  assert.ok('certificationId' in previsto);
  const { estado: despues } = reducir(estado, pedir);
  const nuevo = despues.recibos.find((r: { id: string }) => !estado.recibos.some((x: { id: string }) => x.id === r.id))!;
  assert.equal(previsto.certificationId, nuevo.id);
  assert.equal(previsto.at, nuevo.pasos[0].fecha);
  assert.equal(previsto.reloj, estado.reloj);
  assert.equal(JSON.stringify(estado), antes);
});

test('preverPaso returns the reducer error when the step is not available', () => {
  const previsto = preverPaso(estadoInicial(), { tipo: 'certificar', reciboId: 'no-existe', actor: instructor }, 'certify');
  assert.ok('error' in previsto && typeof previsto.error === 'string');
});

test('aplicarFirmada applies the step with the signed clock even after other actions moved it', () => {
  const estado = estadoInicial();
  const previsto = preverPaso(estado, pedir, 'request');
  assert.ok('reloj' in previsto);
  // Something else happened meanwhile: the clock moved.
  const movido = reducir(estado, { tipo: 'cerrarBienvenida', actor: operadora }).estado;
  assert.notEqual(movido.reloj, estado.reloj);
  const { estado: final, error } = aplicarFirmada(movido, pedir, previsto.reloj);
  assert.equal(error, null);
  const recibo = final.recibos.find((r: { id: string }) => r.id === previsto.certificationId);
  assert.ok(recibo, 'the certification has the signed id');
  assert.equal(recibo.pasos[0].fecha, previsto.at, 'and the signed date');
  assert.ok(final.reloj > movido.reloj, 'the clock never goes back');
});

test('a step is not signed in the state until aplicarFirmada runs', () => {
  const estado = estadoInicial();
  const previsto = preverPaso(estado, pedir, 'request');
  assert.ok('certificationId' in previsto);
  assert.equal(estado.recibos.some((r: { id: string }) => r.id === previsto.certificationId), false);
});

test('the signature record survives a reload, drops an unknown shape and is cleared on restart', () => {
  const store = memoria();
  assert.deepEqual(cargarFirmas(store), firmasVacias());
  const firmas: Firmas = {
    enCurso: [{ clave: 'certificado-100:request', rol: 'operador', paso: 'request', certificationId: 'certificado-100', at: FECHA_MAQUETA, signer: 'C1', hash: 'ab'.repeat(32), reloj: 0, accion: pedir, desde: 1 }],
    ancladas: [{ certificationId: 'certificado-100', paso: 'request', rol: 'operador', signer: 'C1', hash: 'ab'.repeat(32), tx: 'cd'.repeat(32), at: FECHA_MAQUETA }],
  };
  guardarFirmas(store, firmas);
  assert.deepEqual(cargarFirmas(store), firmas);
  store.setItem(CLAVE_FIRMAS, '{"enCurso":5}');
  assert.deepEqual(cargarFirmas(store), firmasVacias());
  guardarFirmas(store, firmas);
  reiniciarFirmas(store);
  assert.equal(store.getItem(CLAVE_FIRMAS), null);
});

test('after the request is signed, what is next is the instructor; after certifying, the supervisor', () => {
  const estado = estadoInicial();
  const previsto = preverPaso(estado, pedir, 'request');
  assert.ok('certificationId' in previsto);
  const pedido = aplicarFirmada(estado, pedir, previsto.reloj).estado;
  const ancladas: Firmas['ancladas'] = [{ certificationId: previsto.certificationId, paso: 'request', rol: 'operador', signer: 'C1', hash: 'ab'.repeat(32), tx: 'cd'.repeat(32), at: previsto.at }];
  assert.deepEqual(queSigue(pedido, ancladas, 'operador'), { rol: 'instructor', paso: 'request', at: previsto.at, reciboId: previsto.certificationId });
  assert.equal(queSigue(pedido, ancladas, 'instructor'), null, 'it is said on the Home of the role that signed');
  assert.equal(queSigue(pedido, [], 'operador'), null, 'nothing signed in this visit, nothing to say');
  // Certified: the operator's Home no longer says it; the instructor's names the supervisor.
  const id = previsto.certificationId;
  let s = pedido;
  for (const a of [
    { tipo: 'responderSolicitud', decision: 'aceptada', reciboId: id },
    ...[1, 2, 3, 4, 5].map(paso => ({ tipo: 'completarPasoEtapa', etapa: 'teorica', paso, reciboId: id })),
    ...[1, 2, 3, 4, 5].map(paso => ({ tipo: 'completarPasoEtapa', etapa: 'practica', paso, reciboId: id })),
    { tipo: 'certificar', reciboId: id },
  ]) {
    const r = reducir(s, { ...a, actor: instructor } as Accion);
    assert.equal(r.error, null, a.tipo);
    s = r.estado;
  }
  const certificadoEn: string = s.recibos.find((r: { id: string }) => r.id === id)!.pasos[1].fecha!;
  const conCertificar = [...ancladas, { certificationId: id, paso: 'certify' as const, rol: 'instructor' as const, signer: 'C2', hash: 'ef'.repeat(32), tx: '12'.repeat(32), at: certificadoEn }];
  assert.equal(queSigue(s, conCertificar, 'operador'), null);
  assert.equal(queSigue(s, conCertificar, 'instructor')?.rol, 'jefatura');
});

test('what is next is said right after the signature, and gives way once the person does something else', () => {
  const estado = estadoInicial();
  const previsto = preverPaso(estado, pedir, 'request');
  assert.ok('certificationId' in previsto);
  const pedido = aplicarFirmada(estado, pedir, previsto.reloj).estado;
  const ancladas: Firmas['ancladas'] = [{ certificationId: previsto.certificationId, paso: 'request', rol: 'operador', signer: 'C1', hash: 'ab'.repeat(32), tx: 'cd'.repeat(32), at: previsto.at }];
  assert.equal(queSigue(pedido, ancladas, 'operador')?.rol, 'instructor');
  const otra = reducir(pedido, { tipo: 'responderPrimeraVez', valor: 'no', actor: operadora });
  assert.equal(otra.error, null);
  const despues = otra.estado;
  assert.equal(queSigue(despues, ancladas, 'operador'), null, 'her own next step comes back');
});

test('a step signed before the mock date is from the seeded history; one of the visit is not', () => {
  assert.equal(esSembrado('2026-11-13T14:00:00Z'), true);
  assert.equal(esSembrado(FECHA_MAQUETA), false);
  assert.equal(esSembrado(undefined), false);
});
