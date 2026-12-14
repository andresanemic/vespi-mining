import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { fechaEnTexto, formatoFecha } from './fechas.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { mensaje } from './mensajes.ts';

const NB = '\u00a0';

test('an English date carries the month in letters, so it reads one way only', () => {
  assert.equal(formatoFecha('2026-12-07', 'en'), `7${NB}Dec${NB}2026`);
  assert.equal(formatoFecha('2027-11-22T15:00:00Z', 'en'), `22${NB}Nov${NB}2027`);
  assert.equal(formatoFecha('2026-12-07', 'en', 'larga'), `7${NB}December${NB}2026`);
  // The time is Santiago's, as in Spanish: 15:00 UTC on 7 December is 12:00 there.
  assert.equal(formatoFecha('2026-12-07T15:00:00Z', 'en', 'hora'), `7${NB}Dec${NB}2026, 12:00`);
});

test('the Spanish date stays as the app wrote it', () => {
  assert.equal(formatoFecha('2026-12-07', 'es'), '07\u2060-\u206012\u2060-\u20602026');
});

test('a date inside a text the logic wrote turns English with the text', () => {
  assert.equal(fechaEnTexto('del 12\u2060-\u206010\u2060-\u20602026.'), `del 12${NB}Oct${NB}2026.`);
  assert.equal(mensaje('Su último registro es del 12\u2060-\u206010\u2060-\u20602026.', 'en'), `Their last record is from 12${NB}Oct${NB}2026.`);
  assert.equal(mensaje('5 autorizaciones vencen en la semana del 21\u2060-\u206012\u2060-\u20602026.', 'en'), `5 authorizations expire in the week of 21${NB}Dec${NB}2026.`);
});
