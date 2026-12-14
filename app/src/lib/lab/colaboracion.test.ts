import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { alumnos, crearRecibo, fechaMaqueta, instructor, instruccionPorAlumno, jefatura, operador, recibosIniciales } from './minera-fixtures.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { asociarCertificado, errores, errorPerfil, etapaCerrada, evaluacionInicial, firmarRegistro, guardarPaso, perfilVisible, puedeConsultarRecibo, puedeEditarPerfil, puedeResponder, puedeVerMensaje, puedeVerSolicitud, recibeAnuncio, transicionSolicitud, type Anuncio, type Mensaje } from './colaboracion.ts';

const recibo = crearRecibo(operador.id, instruccionPorAlumno[operador.id], '200');
const solicitud = { recibo, fecha: fechaMaqueta };
const estado = { recibos: [], solicitudes: [solicitud] };

test('el permiso de edición requiere que coincida la persona', () => {
  assert.equal(puedeEditarPerfil(alumnos[1].id, operador.id), false);
  assert.equal(puedeEditarPerfil(operador.id, operador.id), true);
  assert.ok(errorPerfil('idiomas', '  '));
  assert.equal(errorPerfil('maquinas', ''), undefined);
});

test('el perfil retirado solo abre a quien le pertenece', () => {
  assert.equal(perfilVisible(instructor.id, operador.id, false), false);
  assert.equal(perfilVisible(operador.id, operador.id, false), true);
  assert.equal(perfilVisible(instructor.id, operador.id, true), true);
  assert.equal(asociarCertificado(operador.id, recibosIniciales[0]), recibosIniciales[0]);
});

test('una solicitud privada solo es visible a las dos personas participantes', () => {
  for (const persona of [operador, instructor]) assert.ok(puedeVerSolicitud(persona.id, solicitud));
  for (const persona of [alumnos[1], jefatura]) assert.equal(puedeVerSolicitud(persona.id, solicitud), false);
});

test('el solicitante y las personas ajenas no pueden decidir', () => {
  assert.equal(puedeResponder(operador.id, solicitud), false);
  for (const persona of [operador, jefatura, alumnos[1]]) {
    for (const accion of ['aceptada', 'rechazada'] as const) {
      assert.throws(() => transicionSolicitud(estado, recibo.id, persona.id, accion, 'Motivo'), { message: errores.respuesta });
    }
  }
});

test('la solicitud rechazada queda fuera de la cadena y no se puede aceptar después', () => {
  const rechazado = transicionSolicitud(estado, recibo.id, instructor.id, 'rechazada', 'Falta contexto');
  assert.equal(rechazado.recibos.length, 0);
  assert.throws(() => transicionSolicitud(rechazado, recibo.id, instructor.id, 'aceptada', ''), { message: errores.rechazada });
});

test('aceptar o firmar dos veces conserva un solo certificado', () => {
  const aceptado = transicionSolicitud(estado, recibo.id, instructor.id, 'aceptada', '');
  assert.equal(aceptado.recibos.length, 1);
  assert.throws(() => transicionSolicitud(aceptado, recibo.id, instructor.id, 'aceptada', ''), { message: errores.repetida });
  const certificado = firmarRegistro(aceptado.recibos[0], instructor, fechaMaqueta, true);
  const validado = firmarRegistro(certificado, jefatura, fechaMaqueta, true);
  assert.throws(() => firmarRegistro(validado, jefatura, fechaMaqueta, true), { message: errores.publicacion });
});

test('un certificado ajeno no se puede asociar a la ficha', () => {
  assert.throws(() => asociarCertificado(alumnos[1].id, recibosIniciales[0]), { message: errores.certificado });
  assert.equal(puedeConsultarRecibo(alumnos[1], recibosIniciales[0], operador.id), false);
  assert.equal(puedeConsultarRecibo(alumnos[1], recibosIniciales[0], operador.id, true), true);
});

test('publicar exige las tres firmas y la persona autorizada en cada paso', () => {
  assert.throws(() => asociarCertificado(alumnos[1].id, recibosIniciales[1]), { message: errores.publicacion });
  assert.throws(() => firmarRegistro(recibosIniciales[1], instructor, fechaMaqueta, true), { message: errores.publicacion });
  const publicado = firmarRegistro(recibosIniciales[1], jefatura, fechaMaqueta, true, 'Revisado');
  assert.equal(asociarCertificado(alumnos[1].id, publicado).comentarioValidacion, 'Revisado');
});

test('las dos etapas se completan en orden antes de certificar', () => {
  assert.equal(guardarPaso(evaluacionInicial, 1, 0, 'Terreno.pdf'), evaluacionInicial);
  assert.equal(guardarPaso(evaluacionInicial, 0, 2, 'Ninguna'), evaluacionInicial);
  let avance = evaluacionInicial;
  for (const etapa of [0, 1]) for (let paso = 0; paso < 5; paso++) avance = guardarPaso(avance, etapa, paso, 'Validado por simulación');
  assert.ok(avance.every(etapaCerrada));
  assert.deepEqual(evaluacionInicial, [[], []]);
  const pendiente = recibosIniciales[2];
  assert.throws(() => firmarRegistro(pendiente, instructor, fechaMaqueta, false), { message: errores.publicacion });
  assert.ok(firmarRegistro(pendiente, instructor, fechaMaqueta, true).pasos[1].fecha);
});

test('solo el desvío se comparte con jefatura y los anuncios usan el grupo real', () => {
  const mensaje: Mensaje = { id: 'm', tipo: 'Duda personal', autor: operador.id, destinatario: instructor.id, texto: '¿Podemos conversar?', fecha: fechaMaqueta };
  assert.equal(puedeVerMensaje(jefatura, mensaje), false);
  assert.equal(puedeVerMensaje(jefatura, { ...mensaje, tipo: 'Desvío' }), true);
  const anuncio: Anuncio = { id: 'a', autor: jefatura.id, titulo: 'Atención', texto: 'Revisión en terreno',
    tipo: 'Alerta de entrenamiento', audiencia: { tipo: 'Grupo', valor: 1 }, leidoPor: [] };
  assert.equal(recibeAnuncio(operador, anuncio), true);
  assert.equal(recibeAnuncio(alumnos[1], anuncio), false);
});

test('cuando responde el operador se registra su aceptación y su fecha real', () => {
  const colaboracion = { ...solicitud, vinculo: { de: instructor.id, para: operador.id, necesidad: 'n1', certificable: true } };
  const fechaDecision = '2026-11-27T12:00:00Z';
  const resultado = transicionSolicitud({ ...estado, solicitudes: [colaboracion] }, recibo.id, operador.id, 'aceptada', '', fechaDecision);
  assert.equal(resultado.recibos[0].pasos[0].accion, 'aceptó');
  assert.equal(resultado.recibos[0].pasos[0].fecha, fechaDecision);
});
