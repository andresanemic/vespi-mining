import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, interesesV2, necesidadesV2, personasV2, perfilesV2, recibosV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { elegir, estadoNecesidad, mostrarInteres, notasVisibles, publicarNecesidad, responderAcuerdo } from './necesidades.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { cerrarSolicitud, vistaPersona } from './perfil.ts';

const [necesidad, vencida] = necesidadesV2;
const [primero, segundo] = interesesV2;
const datos = { que: 'Repasar el circuito', cuando: '2026-12-10', revision: 'Verificar el repaso con el instructor' };

test('solo otras personas pueden interesarse una vez y cada nota se mantiene privada salvo para el dueño', () => {
  assert.throws(() => mostrarInteres(necesidad, necesidad.duenoId, 'Nota', FECHA_MAQUETA, interesesV2));
  assert.throws(() => mostrarInteres(necesidad, primero.personaId, 'Nota', FECHA_MAQUETA, interesesV2));
  const propio = mostrarInteres(necesidad, 'instructor', 'Puedo acompañar la práctica', FECHA_MAQUETA, interesesV2);
  assert.deepEqual(notasVisibles(necesidad, [...interesesV2, propio], 'instructor'), [propio]);
  assert.deepEqual(notasVisibles(necesidad, interesesV2, necesidad.duenoId), [primero, segundo]);
});

test('el dueño elige, un rechazo vuelve a abrir la elección y el elegido rechazado no se puede repetir', () => {
  assert.throws(() => elegir(necesidad, primero, datos, primero.personaId, FECHA_MAQUETA));
  const acuerdo = elegir(necesidad, primero, datos, necesidad.duenoId, FECHA_MAQUETA);
  const rechazado = responderAcuerdo(acuerdo, primero.personaId, 'rechazado');
  assert.equal(estadoNecesidad(necesidad, [primero, segundo], [rechazado], FECHA_MAQUETA), 'con interesados');
  assert.throws(() => elegir(necesidad, { ...primero, descartado: true }, datos, necesidad.duenoId, FECHA_MAQUETA));
  assert.throws(() => responderAcuerdo(acuerdo, segundo.personaId, 'confirmado'));
  const antes = structuredClone(recibosV2);
  const confirmado = responderAcuerdo(acuerdo, primero.personaId, 'confirmado');
  assert.equal(estadoNecesidad(necesidad, interesesV2, [confirmado], FECHA_MAQUETA), 'acordada');
  assert.deepEqual(recibosV2, antes);
});

test('vence una necesidad sin acuerdo y publicar requiere título y fecha futura', () => {
  assert.equal(estadoNecesidad(vencida, [], [], FECHA_MAQUETA), 'vencida');
  assert.throws(() => publicarNecesidad({ ...necesidad, titulo: ' ' }, necesidad.duenoId, FECHA_MAQUETA), /Escribe un título/);
  assert.throws(() => publicarNecesidad({ ...necesidad, vence: '2026-12-07' }, necesidad.duenoId, FECHA_MAQUETA), /Elige una fecha posterior a hoy/);
  assert.equal(publicarNecesidad(necesidad, necesidad.duenoId, FECHA_MAQUETA).estado, 'abierta');
});

test('el RUT privado de Eliana solo aparece en su propia ficha', () => {
  const persona = personasV2.find(p => p.id === 'alumno-1')!;
  const perfil = perfilesV2.find(p => p.personaId === persona.id)!;
  assert.equal(Object.hasOwn(vistaPersona(perfil, persona, 'instructor'), 'rut'), false);
  assert.equal(vistaPersona(perfil, persona, persona.id).rut, persona.rut);
});

test('solo operador o instructor pueden cerrar una solicitud antes de certificar', () => {
  const validado = recibosV2.find(r => r.pasos[2].fecha)!;
  const certificado = recibosV2.find(r => r.pasos[1].fecha && !r.pasos[2].fecha)!;
  const abierto = recibosV2.find(r => !r.pasos[1].fecha)!;
  const instructor = { personaId: 'instructor', rol: 'instructor' } as const;
  for (const recibo of [validado, certificado]) assert.throws(() => cerrarSolicitud(recibo, instructor, 'Se reprogramó', FECHA_MAQUETA));
  assert.throws(() => cerrarSolicitud(abierto, { rol: 'jefatura', personaId: 'jefatura' }, 'Se reprogramó', FECHA_MAQUETA));
  assert.equal(cerrarSolicitud(abierto, instructor, 'Se reprogramó', FECHA_MAQUETA).motivo, 'Se reprogramó');
});
