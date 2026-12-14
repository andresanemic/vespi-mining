import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { desviosV2, FECHA_MAQUETA, lecturasV2, materialesV2, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { destinatarios, lectura, pendienteParaJefatura, validarArchivo } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { moverDesvio } from './desvios.ts';

test('un grupo de Transporte tiene seis destinatarios y todos son 36 operadores', () => {
  assert.equal(destinatarios({ tipo: 'grupo', area: 'Transporte', grupo: 2 }, personasV2).length, 6);
  assert.equal(destinatarios({ tipo: 'todos' }, personasV2).length, 36);
});

test('la lectura del ejemplo es 18 de 24 y una persona cuenta una vez', () => {
  const doc = materialesV2[0];
  const { leidos, total, faltan } = lectura(doc, { [doc.id]: [...lecturasV2[doc.id], lecturasV2[doc.id][0], 'instructor'] }, personasV2);
  assert.deepEqual([leidos, total, faltan.length], [18, 24, 6]);
});

test('el documento aparece para jefatura a los nueve días pero no a los tres ni exactamente a siete', () => {
  const doc = materialesV2[0];
  assert.equal(pendienteParaJefatura(doc, lecturasV2, personasV2, FECHA_MAQUETA), true);
  for (const hoy of ['2026-12-01T15:00:00Z', '2026-12-05T15:00:00Z']) {
    assert.equal(pendienteParaJefatura(doc, lecturasV2, personasV2, hoy), false);
  }
});

test('archivo válido solo PDF o DOCX con contenido y hasta 10 MB', () => {
  const pdf = 'application/pdf';
  const word = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const error = { ok: false, error: 'Sube un PDF o un Word de hasta 10 MB' };
  assert.deepEqual(validarArchivo('a.png', 'image/png', 1000), error);
  assert.deepEqual(validarArchivo('a.pdf', pdf, 11 * 1024 * 1024), error);
  assert.deepEqual(validarArchivo('a.doc', 'application/msword', 100), error);
  assert.deepEqual(validarArchivo('a.docx', word, 0), error);
  assert.deepEqual(validarArchivo('a.pdf', pdf, 10 * 1024 * 1024), { ok: true, formato: 'pdf' });
  assert.deepEqual(validarArchivo('a.PDF', '', 1000), { ok: true, formato: 'pdf' });
  assert.deepEqual(validarArchivo('a.docx', word, 1000), { ok: true, formato: 'docx' });
  assert.deepEqual(validarArchivo('a.docx', '', 1000), { ok: true, formato: 'docx' });
  assert.deepEqual(validarArchivo('a.pdf', 'image/png', 1000), error);
});

test('un desvío avanza recibido, en revisión, cerrado sin permitir saltos ni retroceso', () => {
  const recibido = desviosV2[0];
  assert.throws(() => moverDesvio(recibido, 'cerrado'), /estado/);
  const revision = moverDesvio(recibido, 'en revisión');
  assert.equal(revision.estado, 'en revisión');
  assert.throws(() => moverDesvio(revision, 'recibido'), /estado/);
  const cerrado = moverDesvio(revision, 'cerrado');
  assert.equal(cerrado.estado, 'cerrado');
  assert.equal(recibido.estado, 'recibido');
  assert.throws(() => moverDesvio(cerrado, 'cerrado'), /estado/);
});
