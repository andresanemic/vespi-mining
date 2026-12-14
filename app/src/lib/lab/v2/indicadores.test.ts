import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar } from '../three-step.ts';
import {
  asignadosV2, brechasV2, cartasV2, cierresV2, desviosV2, evaluacionesInstructorV2, FECHA_MAQUETA,
  fichasV2, interesesV2, lecturasV2, materialesV2, necesidadesV2, observacionesV2, personasV2,
  perfilesV2, recibosV2, solicitudesV2, vencimientosV2,
  calidadV2, hechosV2,
// @ts-expect-error Node runs the lab tests directly from TypeScript.
} from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { alumnosConPendiente, cifraArea, cumplidoYAtencion, embudo, grupos, operadoresDe, pasesActuales, pendientes, personalAlDia, promedioInstructor, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { habilidades, handicap, indiceCumplimiento, nivelesArea, tramosArea } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { SECCIONES, seccionDe } from './rutas.ts';
import type { EstadoMaqueta } from './tipos';

const estado: EstadoMaqueta = {
  version: 1, reloj: 0, recibos: recibosV2, solicitudes: solicitudesV2, brechas: brechasV2,
  pases: recibosV2.flatMap(r => vencimientosV2[r.id] ? [{ reciboId: r.id, personaId: r.alumnoId, vence: vencimientosV2[r.id] }] : []),
  etapas: {}, lecturas: lecturasV2, materiales: materialesV2, desvios: desviosV2, anuncios: [], mensajes: [],
  perfiles: perfilesV2, cierres: cierresV2, necesidades: necesidadesV2, intereses: interesesV2, acuerdos: [],
  correcciones: {}, reemplazos: {}, cartas: cartasV2, fichas: fichasV2, evaluacionesInstructor: evaluacionesInstructorV2,
  observaciones: observacionesV2, evaluacionesJefatura: [], asignados: asignadosV2, aperturas: {}, celebradas: {}, avatares: {},
  hechos: hechosV2, calidad: calidadV2, primeraVez: {}, bienvenidaCerrada: {}, senalesRevisadas: {}, descargas: {},
};

test('vigencia distingue 16 días, vencido y 60 días', () => {
  assert.deepEqual(vigencia('2026-12-23', FECHA_MAQUETA), { estado: 'por vencer', dias: 16 });
  assert.equal(vigencia('2026-12-01', FECHA_MAQUETA).estado, 'vencido');
  assert.deepEqual(vigencia('2027-02-05', FECHA_MAQUETA), { estado: 'vigente', dias: 60 });
});

test('personal al día usa solo autorizados y devuelve null sin denominador', () => {
  const [a, b, c] = personasV2;
  const pases = [{ personaId: a.id, reciboId: 'a', vence: '2026-12-01' }, { personaId: b.id, reciboId: 'b', vence: '2026-12-23' }];
  assert.deepEqual(personalAlDia([a, b, c], pases, FECHA_MAQUETA), { porcentaje: 50, alDia: 1, total: 2, sinAutorizacion: 1 });
  assert.equal(personalAlDia([], [], FECHA_MAQUETA).porcentaje, null);
});

test('por validar baja en uno tras firmar jefatura', () => {
  const inicial = pendientes(estado, 'jefatura', 'jefatura').find(f => f.texto === 'Por validar');
  const antes = inicial?.cantidad ?? 0;
  assert.ok(antes > 0, 'los datos de partida traen certificados por validar');
  const recibo = estado.recibos.find(r => r.pasos[1].fecha && !r.pasos[2].fecha)!;
  const validado = avanzar(recibo, 'jefatura', FECHA_MAQUETA);
  const siguiente = { ...estado, recibos: estado.recibos.map(r => r.id === recibo.id ? validado : r) };
  assert.equal(pendientes(siguiente, 'jefatura', 'jefatura').find(f => f.texto === 'Por validar')?.cantidad, antes - 1);
});

test('requiere atención incluye falta de autorización, lecturas atrasadas, desvíos y alertas', () => {
  const nuevo = { ...materialesV2[0], id: 'reciente', titulo: 'Documento reciente', publicadoEn: '2026-12-04T15:00:00Z' };
  const { atencion } = cumplidoYAtencion({ ...estado, materiales: [...materialesV2, nuevo] }, 'Transporte');
  const textos = atencion.map(f => f.texto).join('\n');
  // Tres sin ninguna certificación validada y una con la suya anulada en la revisión de calidad.
  assert.match(textos, /4 personas sin autorización/);
  assert.match(textos, /sin leer: 6 personas/);
  assert.doesNotMatch(textos, /Documento reciente/);
  for (const d of desviosV2.filter(d => d.estado !== 'cerrado')) assert.ok(textos.includes(d.texto));
  for (const o of observacionesV2.filter(o => o.tipo === 'Alerta de entrenamiento')) assert.ok(textos.includes(o.texto));
});

test('índice, embudo, habilidades y agregados respetan sus bases y privacidad', () => {
  const indice = indiceCumplimiento('alumno-1', estado);
  assert.deepEqual(indice.componentes, { autorizaciones: 25, renovaciones: 0, lecturas: 0, brechas: 25 });
  assert.equal(indice.total, 50);
  const enRegla = { ...estado, lecturas: { 'freno-servicio': ['alumno-1'] }, pases: estado.pases.map(p => p.personaId === 'alumno-1' ? { ...p, vence: '2027-12-07' } : p) };
  assert.equal(indiceCumplimiento('alumno-1', enRegla).total, 100);
  assert.equal(indiceCumplimiento('alumno-1', { ...estado, pases: estado.pases.map(p => p.reciboId === 'certificado-002' ? { ...p, vence: '2026-12-01' } : p) }).componentes.autorizaciones, 0);
  const cerrado = estado.recibos.find(r => r.id === cierresV2[0].reciboId)!;
  const certificadoCerrado = avanzar(avanzar(cerrado, 'instructor', FECHA_MAQUETA), 'jefatura', FECHA_MAQUETA);
  const conCierre = { ...estado, recibos: estado.recibos.map(r => r.id === cerrado.id ? certificadoCerrado : r), reemplazos: { [cerrado.id]: 'certificado-002' } };
  assert.deepEqual(embudo(conCierre, 'Transporte'), embudo(estado, 'Transporte'));
  assert.equal(indiceCumplimiento('alumno-1', conCierre).componentes.renovaciones, 0);
  assert.deepEqual(handicap('alumno-1', estado), { nivel: 2, habilidades: 2 });
  assert.deepEqual(habilidades('alumno-1', estado).bloqueadas.map(h => [h.programa, h.equipo]), [['Más', 'CAEX serie E']]);
  assert.equal(habilidades('alumno-1', { ...estado, recibos: [...estado.recibos, { ...recibosV2[0], id: 'duplicado' }] }).desbloqueadas.length, 2);
  assert.equal(habilidades('alumno-1', { ...estado, pases: [] }).desbloqueadas.length, 2);
  assert.equal(handicap('sin-certificaciones', estado).nivel, null);
  assert.deepEqual(Object.keys(tramosArea(estado, 'Transporte')), ['promedio', 'tramos']);
  assert.deepEqual(Object.keys(nivelesArea(estado, 'Transporte')).sort(), ['1', '2', '3', '4', 'sinNivel']);
  assert.equal(promedioInstructor(evaluacionesInstructorV2, 'instructor'), 6.6);
  assert.equal(promedioInstructor([], 'instructor'), null);
  assert.deepEqual(grupos(estado, 'Transporte').map(g => [g.grupo, g.personas]), [[1, 6], [2, 6], [3, 6], [4, 6]]);
});

test('el índice no premia la falta de datos: sin autorizaciones ese componente vale 0, y sin nada que medir no hay índice', () => {
  const sinPase = personasV2.find((p: { id: string; rol: string }) => p.rol === 'operador' && !estado.pases.some(x => x.personaId === p.id))!;
  assert.ok(sinPase, 'los datos de partida traen un operador sin autorizaciones');
  const conDocumentos = indiceCumplimiento(sinPase.id, estado);
  assert.equal(conDocumentos.componentes.autorizaciones, 0, 'sin autorizaciones, el componente vale 0 y no 25');
  assert.ok(conDocumentos.total !== null && conDocumentos.total < 80, 'no llega al umbral de beneficio');
  const sinNada = { ...estado, materiales: [] };
  assert.equal(indiceCumplimiento(sinPase.id, sinNada).total, null, 'sin autorizaciones ni documentos no hay índice');
  const conIndice = operadoresDe(sinPase.area).filter((p: { id: string }) => indiceCumplimiento(p.id, sinNada).total !== null).length;
  const tramos = tramosArea(sinNada, sinPase.area);
  assert.equal(Object.values(tramos.tramos).reduce((a: number, b) => a + (b as number), 0), conIndice, 'quien no tiene índice no entra en ningún tramo');
  assert.ok(tramos.promedio === null || Number.isFinite(tramos.promedio));
});

test('todo pendiente lleva a una sección que existe para su rol', () => {
  const sinDecidir = { ...estado, solicitudes: estado.solicitudes.map((s, i) => i === estado.solicitudes.findIndex(x => x.recibo.pasos[1].personaId === 'instructor') ? { ...s, decision: undefined } : s) };
  const casos = [['operador', 'alumno-1'], ['instructor', 'instructor'], ['jefatura', 'jefatura']] as const;
  for (const [rol, personaId] of casos) {
    for (const fila of pendientes(sinDecidir, rol, personaId)) {
      assert.ok(SECCIONES[rol].includes(seccionDe(fila.destino)), `${rol}: «${fila.texto}» lleva a «${fila.destino}», que no es una sección de su rol`);
    }
  }
  const solicitudes = pendientes(sinDecidir, 'instructor', 'instructor').find(f => f.clave === 'solicitudes');
  assert.ok(solicitudes, 'el instructor tiene una solicitud por aceptar');
  assert.equal(seccionDe(solicitudes.destino), 'alumnos', 'las solicitudes por aceptar se ven en Alumnos');
});

test('la cifra del área cuenta a todas sus personas: quien no tiene autorizaciones no está al día', () => {
  const total = operadoresDe('Transporte').length;
  const cifra = cifraArea(estado, 'Transporte', FECHA_MAQUETA);
  assert.equal(cifra.total, total, 'el denominador es toda el área, tenga o no autorizaciones');
  const conPaseSinVencer = operadoresDe('Transporte').filter((p: { id: string }) => {
    const propios = pasesActuales(estado).filter((x: { personaId: string }) => x.personaId === p.id);
    return propios.length > 0 && propios.every((x: { vence: string }) => vigencia(x.vence, FECHA_MAQUETA).estado !== 'vencido');
  }).length;
  assert.equal(cifra.alDia, conPaseSinVencer);
  assert.equal(cifra.porcentaje, Math.round(100 * conPaseSinVencer / total));
  assert.deepEqual(cifraArea({ ...estado, pases: [] }, 'Transporte', FECHA_MAQUETA), { alDia: 0, total, porcentaje: 0 });
  assert.deepEqual(cifraArea(estado, 'Sin personas' as never, FECHA_MAQUETA), { alDia: 0, total: 0, porcentaje: null });
});

test('una renovación pendiente dice si la autorización está por vencer o ya venció', () => {
  const porVencer = { ...estado, pases: estado.pases.map(p => p.reciboId === 'certificado-002' ? { ...p, vence: '2026-12-20' } : p) };
  const vencida = { ...estado, pases: estado.pases.map(p => p.reciboId === 'certificado-002' ? { ...p, vence: '2026-12-01' } : p) };
  const fila = (e: typeof estado) => pendientes(e, 'operador', 'alumno-1').find((f: { clave: string }) => f.clave === 'certificado-002');
  assert.equal(fila(porVencer)?.estado, 'Por vencer');
  assert.equal(fila(vencida)?.estado, 'Vencida');
});

test('el instructor sabe a cuántos de sus alumnos les falta algo: una lectura suya o una autorización por renovar', () => {
  const faltan = alumnosConPendiente(estado, 'instructor');
  assert.ok(faltan.length > 0, 'en los datos de partida hay lecturas sin confirmar');
  assert.ok(faltan.every((id: string) => estado.asignados[id]), 'solo cuenta a sus alumnos');
  const todos = Object.keys(estado.asignados);
  const leido = { ...estado, lecturas: Object.fromEntries(estado.materiales.map(m => [m.id, todos])), pases: estado.pases.map(p => ({ ...p, vence: '2027-12-01' })) };
  assert.deepEqual(alumnosConPendiente(leido, 'instructor'), []);
});
