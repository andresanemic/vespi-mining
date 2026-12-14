import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { puedeAbrir, veTrabajo } from './permisos.ts';
import type { Actor } from './tipos';

type P = { id: string; rol: string; area: string; grupo: number };
const estado = estadoInicial();
const operadores: P[] = personasV2.filter((p: P) => p.rol === 'operador');
const eliana: Actor = { rol: 'operador', personaId: 'alumno-1' };
const companero: Actor = { rol: 'operador', personaId: operadores.find(p => p.area === 'Transporte' && p.id !== 'alumno-1')!.id };
const instructor: Actor = { rol: 'instructor', personaId: 'instructor' };
const jefatura: Actor = { rol: 'jefatura', personaId: 'jefatura' };
const deOtraArea = operadores.find(p => p.area !== 'Transporte')!;
const jefaturaAjena: Actor = { rol: 'jefatura', personaId: deOtraArea.id };

test('los datos de trabajo de una persona los ven ella, su instructor y la jefatura de su área; ningún par', () => {
  assert.equal(veTrabajo(eliana, 'alumno-1', estado), true);
  assert.equal(veTrabajo(instructor, 'alumno-1', estado), true);
  assert.equal(veTrabajo(jefatura, 'alumno-1', estado), true);
  assert.equal(veTrabajo(companero, 'alumno-1', estado), false, 'un operador no ve los datos de trabajo de otro');
  assert.equal(veTrabajo(jefaturaAjena, 'alumno-1', estado), false, 'la jefatura de otra área no los ve con nombre');
});

test('un certificado, un documento y una hoja de validación se abren solo para quien puede verlos', () => {
  const propio = estado.recibos.find(r => r.alumnoId === 'alumno-1' && r.pasos[2].fecha)!;
  assert.equal(puedeAbrir(eliana, 'certificado', propio.id, estado), true);
  assert.equal(puedeAbrir(instructor, 'certificado', propio.id, estado), true);
  assert.equal(puedeAbrir(jefatura, 'certificado', propio.id, estado), true);
  assert.equal(puedeAbrir(companero, 'certificado', propio.id, estado), false, 'otro operador no abre un certificado ajeno');
  assert.equal(puedeAbrir(eliana, 'certificado', 'no-existe', estado), false);

  const documento = estado.materiales[0];
  assert.equal(puedeAbrir(eliana, 'documento', documento.id, estado), true, 'Eliana es destinataria del documento de ejemplo');
  assert.equal(puedeAbrir({ rol: 'operador', personaId: deOtraArea.id }, 'documento', documento.id, estado), false, 'quien no es destinatario no lo abre');
  assert.equal(puedeAbrir(instructor, 'documento', documento.id, estado), true, 'quien lo publicó lo abre');

  const porValidar = estado.recibos.find(r => r.pasos[1].fecha && !r.pasos[2].fecha)!;
  assert.ok(porValidar, 'los datos de partida traen un certificado por validar');
  assert.equal(puedeAbrir(jefatura, 'validar', porValidar.id, estado), true);
  assert.equal(puedeAbrir(jefaturaAjena, 'validar', porValidar.id, estado), false, 'la jefatura de otra área no valida');
  assert.equal(puedeAbrir(instructor, 'validar', porValidar.id, estado), false);

  assert.equal(puedeAbrir(instructor, 'alumno', 'alumno-1', estado), true);
  assert.equal(puedeAbrir(eliana, 'alumno', companero.personaId, estado), false);
});
