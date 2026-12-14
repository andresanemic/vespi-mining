// La tarjeta de la persona: qué lleva la imagen que se descarga y qué no.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial, reducir } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { datosTarjeta, textoHojaTarjeta } from './tarjeta.ts';

const actor = (id: string) => { const p = personasV2.find((x: { id: string }) => x.id === id)!; return { personaId: p.id, rol: p.rol }; };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- la acción se arma a mano en cada prueba
const aplicar = (estado: any, accion: any) => { const r = reducir(estado, accion); assert.equal(r.error, null, JSON.stringify(accion)); return r.estado; };

test('la tarjeta lleva nombre, cargo, etapa, imagen y medallas; nunca RUT, contacto ni domicilio', () => {
  const e = estadoInicial();
  const t = datosTarjeta('alumno-1', e)!;
  assert.equal(t.nombre, 'Eliana Brumaclara');
  assert.equal(t.etapa, 'Puedo');
  assert.equal(t.imagen, 'aprendiz', 'el arquetipo por defecto del operador');
  assert.ok(t.medallas.length >= 2 && t.medallas.every((m: string) => / · /.test(m)));
  assert.ok(t.cargo && t.linea.includes('Transporte'));
  assert.doesNotMatch(JSON.stringify(t), /99\.9|@|Villa|rut|domicilio|contacto/i);
});

test('con «Reconocimientos» en privado la tarjeta sale sin medallas, y la hoja previa lo dice', () => {
  let e = estadoInicial();
  assert.equal(textoHojaTarjeta('alumno-1', e).length, 1, 'con todo visible, un solo párrafo');
  e = aplicar(e, { tipo: 'cambiarVisibilidad', actor: actor('alumno-1'), campo: 'reconocimientos', visibilidad: 'privado' });
  const t = datosTarjeta('alumno-1', e)!;
  assert.deepEqual(t.medallas, []);
  assert.equal(t.conMedallas, false);
  assert.deepEqual(textoHojaTarjeta('alumno-1', e), [
    'La imagen lleva tu nombre, tu cargo, tu área, tus programas y tu imagen de perfil. Al descargarla queda guardada en tu dispositivo, fuera de la app.',
    'Tus medallas no van, porque las tienes en privado.',
  ]);
});

test('con el cargo o el grupo en privado, la tarjeta no los lleva; el instructor y la jefatura no tienen etapa', () => {
  let e = estadoInicial();
  e = aplicar(e, { tipo: 'cambiarVisibilidad', actor: actor('alumno-1'), campo: 'cargo', visibilidad: 'privado' });
  e = aplicar(e, { tipo: 'cambiarVisibilidad', actor: actor('alumno-1'), campo: 'grupo', visibilidad: 'privado' });
  const t = datosTarjeta('alumno-1', e)!;
  assert.equal(t.cargo, '');
  assert.doesNotMatch(t.linea, /grupo/i);
  assert.equal(datosTarjeta('instructor', e)!.etapa, null);
  assert.equal(datosTarjeta('jefatura', e)!.etapa, null);
  assert.equal(datosTarjeta('nadie', e), null);
});

test('la foto propia va en la tarjeta en lugar del arquetipo', () => {
  let e = estadoInicial();
  e = aplicar(e, { tipo: 'elegirAvatar', actor: actor('alumno-1'), valor: 'data:image/webp;base64,AAAA' });
  assert.equal(datosTarjeta('alumno-1', e)!.imagen, 'data:image/webp;base64,AAAA');
});
