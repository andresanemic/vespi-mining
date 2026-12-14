import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { etiqueta } from './etiquetas.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { areas, equipoPorArea, personasV2, programasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { instruccionPorAlumno } from '../minera-fixtures.ts';

const conTilde = /[áéíóúüñ]/i;

test('every area, role title, equipment and topic of the seed data has an English label', () => {
  const estado = estadoInicial();
  const valores: (readonly [Parameters<typeof etiqueta>[0], string])[] = [
    ...areas.map((a: string) => ['area', a] as const),
    ...personasV2.map((p: { cargo: string }) => ['cargo', p.cargo] as const),
    ...Object.values(equipoPorArea).map(e => ['equipo', e as string] as const),
    ...estado.recibos.map((r: { equipo: string }) => ['equipo', r.equipo] as const),
    ...estado.recibos.map((r: { tema: string }) => ['tema', r.tema] as const),
    ...Object.values(instruccionPorAlumno).map(i => ['tema', (i as { tema: string }).tema] as const),
    ...estado.necesidades.filter((n: { tema: string }) => !Object.values(equipoPorArea).includes(n.tema)).map((n: { tema: string }) => ['tema', n.tema] as const),
  ];
  const sinIngles = [...new Set(valores.map(([tipo, valor]) => `${tipo}|${valor}`))].filter(clave => {
    const [tipo, valor] = clave.split('|') as [Parameters<typeof etiqueta>[0], string];
    const ingles = etiqueta(tipo, valor, 'en');
    return ingles === valor || conTilde.test(ingles);
  });
  assert.deepEqual(sinIngles, []);
});

test('the four programs keep their names, and Spanish comes back as it is', () => {
  for (const programa of programasV2) assert.equal(etiqueta('programa', programa, 'en'), programa);
  assert.equal(etiqueta('area', 'Transporte', 'es'), 'Transporte');
  assert.equal(etiqueta('equipo', 'Cargador frontal', 'en'), 'Cargador frontal', 'a value a person typed comes back as typed');
});
