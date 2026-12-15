import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { EQUIPOS, equipoDe, programaDe } from './catalog.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { equipoPorArea, programasV2 } from '../lab/v2/datos.ts';

test('CAEX serie E, caex serie e and Caex Serie É match 1; Cargador frontal matches nothing', () => {
  assert.equal(equipoDe('CAEX serie E'), 1);
  assert.equal(equipoDe('caex serie e'), 1);
  assert.equal(equipoDe('Caex Serie É'), 1);
  assert.equal(equipoDe('  CAEX   serie E '), 1);
  assert.equal(equipoDe('Cargador frontal'), null);
  assert.equal(equipoDe('CAEX'), null, 'a partial name is not the equipment');
  assert.equal(equipoDe(''), null);
});

test('the catalog is the mock\'s equipment by area, and every program name maps to its circuit number', () => {
  assert.deepEqual(Object.values(equipoPorArea).map(e => equipoDe(e as string)).sort(), [1, 2, 3, 4]);
  assert.deepEqual(Object.values(EQUIPOS).sort(), Object.values(equipoPorArea).sort());
  assert.deepEqual((programasV2 as string[]).map(programaDe), [0, 1, 2, 3]);
  assert.equal(programaDe('mas'), 2);
  assert.equal(programaDe('Otro'), null);
});
