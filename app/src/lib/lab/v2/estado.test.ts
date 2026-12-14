import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { buscarCertificado, estadoInicial, reducir, restaurar, rolDesdeURL, serializar, type Accion } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { pasesActuales, personalAlDia, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { historial } from '../three-step.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { instructorDe } from './tramite.ts';
import type { Actor, EstadoMaqueta } from './tipos';

const operador: Actor = { rol: 'operador', personaId: 'alumno-1' };
const instructor: Actor = { rol: 'instructor', personaId: 'instructor' };
const jefatura: Actor = { rol: 'jefatura', personaId: 'jefatura' };
const pedido = { programa: 'Más', equipo: 'CAEX serie E', tema: 'Evaluación en CAEX serie E' } as const;

function aplicar(estado: EstadoMaqueta, accion: Accion) {
  const resultado = reducir(estado, accion);
  assert.equal(resultado.error, null, JSON.stringify(accion));
  return resultado.estado;
}

function rechaza(estado: EstadoMaqueta, accion: Accion) {
  const resultado = reducir(estado, accion);
  assert.strictEqual(resultado.estado, estado);
  assert.ok(resultado.error);
}

function evaluar(estado: EstadoMaqueta, reciboId: string) {
  let nuevo = aplicar(estado, { tipo: 'responderSolicitud', actor: instructor, reciboId, decision: 'aceptada' });
  for (const etapa of ['teorica', 'practica'] as const) for (let paso = 1; paso <= 5; paso++) {
    nuevo = aplicar(nuevo, { tipo: 'completarPasoEtapa', actor: instructor, reciboId, etapa, paso });
  }
  return aplicar(nuevo, { tipo: 'certificar', actor: instructor, reciboId });
}

test('pedir, aceptar, evaluar, certificar, devolver, corregir y validar registra cuatro firmas', () => {
  const solicitado = aplicar(estadoInicial(), { tipo: 'pedir', actor: operador, ...pedido });
  const reciboId = solicitado.solicitudes.at(-1)!.recibo.id;
  const certificado = evaluar(solicitado, reciboId);
  const devuelto = aplicar(certificado, { tipo: 'devolver', actor: jefatura, reciboId, comentario: 'Explica el resultado final' });
  rechaza(devuelto, { tipo: 'certificar', actor: instructor, reciboId });
  const corregido = aplicar(devuelto, { tipo: 'registrarCorreccion', actor: instructor, reciboId, texto: 'El resultado está explicado.' });
  const certificadoOtraVez = aplicar(corregido, { tipo: 'certificar', actor: instructor, reciboId });
  rechaza(certificadoOtraVez, { tipo: 'validar', actor: operador, reciboId });
  const antesDeValidar = structuredClone(certificadoOtraVez);
  const validado = aplicar(certificadoOtraVez, { tipo: 'validar', actor: jefatura, reciboId });
  rechaza(validado, { tipo: 'validar', actor: jefatura, reciboId });
  const eventos = historial(buscarCertificado(validado, reciboId)!);
  assert.deepEqual(eventos.map(e => e.paso), [1, 2, 2, 3]);
  assert.equal(eventos[1].devuelta?.comentario, 'Explica el resultado final');
  const pase = validado.pases.find(p => p.reciboId === reciboId);
  assert.equal(pase?.personaId, operador.personaId);
  assert.equal(vigencia(pase!.vence, FECHA_MAQUETA).estado, 'vigente');
  assert.deepEqual(certificadoOtraVez, antesDeValidar);
});

test('un doble pedido deja uno y renovar vincula y retira el pase previo al validar', () => {
  const base = estadoInicial();
  const solicitada = aplicar(base, { tipo: 'pedir', actor: operador, ...pedido });
  const segunda = reducir(solicitada, { tipo: 'pedir', actor: operador, ...pedido }).estado;
  assert.equal(segunda.solicitudes.length, solicitada.solicitudes.length);
  // Una autorización vencida de un alumno de Gabriel: con tres instructores, cada solicitud va al de esa persona.
  const anterior = base.pases.find(p => p.vence === '2026-11-30' && instructorDe(p.personaId, base) === 'instructor')!;
  const renovada = aplicar(base, { tipo: 'renovar', actor: { rol: 'operador', personaId: anterior.personaId }, reciboId: anterior.reciboId });
  const reciboId = renovada.solicitudes.at(-1)!.recibo.id;
  const vigente = aplicar(evaluar(renovada, reciboId), { tipo: 'validar', actor: jefatura, reciboId });
  assert.equal(vigente.reemplazos[reciboId], anterior.reciboId);
  assert.equal(vigente.pases.find(p => p.reciboId === reciboId)?.vence, '2027-12-07');
  assert.ok(!pasesActuales(vigente).some(p => p.reciboId === anterior.reciboId));
  assert.equal(personalAlDia(personasV2, pasesActuales(vigente), FECHA_MAQUETA).alDia, personalAlDia(personasV2, pasesActuales(base), FECHA_MAQUETA).alDia + 1);
});

test('restaurar rechaza JSON corrupto, otra versión, campos ausentes y datos de tipo incorrecto', () => {
  const base = estadoInicial();
  const { recibos: omitidos, ...incompleto } = base;
  assert.ok(omitidos.length);
  for (const texto of [null, '{malo', JSON.stringify({ ...base, version: 0 }), JSON.stringify(incompleto),
    JSON.stringify({ ...base, recibos: [null] }), JSON.stringify({ ...base, asignados: [] }),
    JSON.stringify({ ...base, lecturas: { ejemplo: 'alumno-1' } })]) {
    assert.deepEqual(restaurar(texto), base);
  }
  assert.deepEqual(restaurar(serializar(base)), base);
  assert.equal(rolDesdeURL('admin'), null);
  assert.equal(rolDesdeURL('operador'), 'operador');
});

test('documentos de la visita y sus lecturas no sobreviven una recarga', () => {
  const publicado = aplicar(estadoInicial(), {
    tipo: 'publicarMaterial', actor: instructor, titulo: 'Repaso', destino: { tipo: 'todos' },
    archivo: { nombre: 'repaso.pdf', tipo: 'application/pdf', bytes: 1024, url: 'blob:repaso' },
  });
  const id = publicado.materiales.at(-1)!.id;
  rechaza(publicado, { tipo: 'confirmarLectura', actor: operador, id });
  const abierto = aplicar(publicado, { tipo: 'abrirDocumento', actor: operador, id });
  const confirmado = aplicar(abierto, { tipo: 'confirmarLectura', actor: operador, id });
  assert.deepEqual(confirmado.lecturas[id], [operador.personaId]);
  const recargado = restaurar(serializar(confirmado));
  assert.equal(recargado.lecturas[id], undefined);
  assert.equal(recargado.materiales.some(m => m.id === id), false);
  assert.deepEqual(aplicar(confirmado, { tipo: 'reiniciar', actor: jefatura }), estadoInicial());
});

test('el reductor conserva estado ante acciones inválidas y controla cartas, alumnos y notas', () => {
  const base = estadoInicial();
  for (const accion of [
    { tipo: 'enviarCarta', actor: operador, operadorId: operador.personaId, texto: 'Gracias' },
    { tipo: 'enviarCarta', actor: instructor, operadorId: operador.personaId, texto: ' ' },
    { tipo: 'incorporarAlumno', actor: instructor, operadorId: operador.personaId, programa: 'Más' },
    { tipo: 'evaluarInstructor', actor: operador, calificacion: 7.5, anotacion: 'Nota' },
    { tipo: 'evaluarInstructor', actor: operador, calificacion: 0.9, anotacion: 'Nota' },
    { tipo: 'evaluarPersona', actor: instructor, personaId: operador.personaId, competencias: 'Práctica', nota: 'En curso' },
  ] satisfies Accion[]) rechaza(base, accion);
  const carta = aplicar(base, { tipo: 'enviarCarta', actor: instructor, operadorId: operador.personaId, texto: 'Gracias por ayudar al grupo.' });
  assert.equal(carta.cartas.at(-1)?.para, operador.personaId);
  const calificada = aplicar(carta, { tipo: 'evaluarInstructor', actor: operador, calificacion: 6.0, anotacion: 'Anotación actualizada' });
  assert.equal(calificada.evaluacionesInstructor.length, base.evaluacionesInstructor.length);
  assert.equal(calificada.evaluacionesInstructor.find(e => e.operadorId === operador.personaId)?.calificacion, 6);
  assert.doesNotThrow(() => reducir(base, null as unknown as Accion));
});

test('restaurar conserva una sesión guardada antes de una versión anterior y completa vacíos los campos nuevos', () => {
  const pedida = aplicar(estadoInicial(), { tipo: 'pedir', actor: operador, ...pedido });
  const { celebradas, avatares, ...anterior } = JSON.parse(serializar(pedida));
  assert.deepEqual([celebradas, avatares], [{}, {}]);
  const restaurada = restaurar(JSON.stringify(anterior));
  assert.equal(restaurada.solicitudes.length, pedida.solicitudes.length, 'la solicitud firmada sigue ahí');
  assert.deepEqual(restaurada.recibos, pedida.recibos);
  assert.deepEqual(restaurada.perfiles, pedida.perfiles);
  assert.deepEqual([restaurada.celebradas, restaurada.avatares], [{}, {}]);
});

test('restaurar vuelve a los datos de partida si la sesión es incoherente', () => {
  const base = estadoInicial();
  const guardada = JSON.parse(serializar(base));
  const paseHuerfano = { ...guardada, pases: [...guardada.pases, { personaId: 'alumno-1', reciboId: 'no-existe', vence: '2027-06-01' }] };
  assert.deepEqual(restaurar(JSON.stringify(paseHuerfano)), base);
  const validado = guardada.recibos.find((r: { pasos: { fecha?: string }[] }) => r.pasos[2].fecha);
  assert.ok(validado, 'los datos de partida traen un certificado validado');
  const sinSegunda = { ...guardada, recibos: guardada.recibos.map((r: { id: string; pasos: { fecha?: string }[] }) =>
    r.id === validado.id ? { ...r, pasos: [r.pasos[0], { ...r.pasos[1], fecha: undefined }, r.pasos[2]] } : r) };
  assert.deepEqual(restaurar(JSON.stringify(sinSegunda)), base);
  const lecturaHuerfana = { ...guardada, lecturas: { ...guardada.lecturas, 'documento-inexistente': ['alumno-1'] } };
  assert.deepEqual(restaurar(JSON.stringify(lecturaHuerfana)), base);
});

test('la lectura de un documento se confirma solo después de abrirlo, y cada persona abre el suyo', () => {
  const base = estadoInicial();
  const otro: Actor = { rol: 'operador', personaId: personasV2.find((p: { id: string; rol: string; area: string }) => p.rol === 'operador' && p.area === 'Transporte' && p.id !== 'alumno-1')!.id };
  rechaza(base, { tipo: 'confirmarLectura', actor: operador, id: 'freno-servicio' });
  const abiertoPorOtro = aplicar(base, { tipo: 'abrirDocumento', actor: otro, id: 'freno-servicio' });
  rechaza(abiertoPorOtro, { tipo: 'confirmarLectura', actor: operador, id: 'freno-servicio' });
  const abierto = aplicar(abiertoPorOtro, { tipo: 'abrirDocumento', actor: operador, id: 'freno-servicio' });
  const leido = aplicar(abierto, { tipo: 'confirmarLectura', actor: operador, id: 'freno-servicio' });
  assert.ok(leido.lecturas['freno-servicio'].includes('alumno-1'));
  assert.deepEqual(aplicar(leido, { tipo: 'reiniciar', actor: jefatura }).aperturas, {}, 'reiniciar borra las aperturas');
  const fuera: Actor = { rol: 'operador', personaId: personasV2.find((p: { id: string; rol: string; area: string }) => p.rol === 'operador' && p.area !== 'Transporte')!.id };
  rechaza(base, { tipo: 'abrirDocumento', actor: fuera, id: 'freno-servicio' });
});

test('un instructor mueve solo los desvíos de sus alumnos', () => {
  const base = estadoInicial();
  const sinAsignar: Actor = { rol: 'operador', personaId: personasV2.find((p: { id: string; rol: string }) => p.rol === 'operador' && !base.asignados[p.id])!.id };
  const ajeno = aplicar(base, { tipo: 'reportarDesvio', actor: sinAsignar, texto: 'Baliza apagada en la rampa.' });
  rechaza(ajeno, { tipo: 'moverDesvio', actor: instructor, id: ajeno.desvios.at(-1)!.id, estado: 'en revisión' });
  const propio = aplicar(base, { tipo: 'reportarDesvio', actor: operador, texto: 'Baliza apagada en la rampa.' });
  assert.equal(aplicar(propio, { tipo: 'moverDesvio', actor: instructor, id: propio.desvios.at(-1)!.id, estado: 'en revisión' }).desvios.at(-1)!.estado, 'en revisión');
});

test('celebrar exige una etapa nueva: sin ella no escribe nada, y no se celebra dos veces', () => {
  const base = estadoInicial();
  rechaza(base, { tipo: 'celebrar', actor: operador });
  const pedida = aplicar(base, { tipo: 'pedir', actor: operador, ...pedido });
  const reciboId = pedida.solicitudes.at(-1)!.recibo.id;
  const validada = aplicar(evaluar(pedida, reciboId), { tipo: 'validar', actor: jefatura, reciboId });
  const celebrada = aplicar(validada, { tipo: 'celebrar', actor: operador });
  assert.equal(celebrada.celebradas['alumno-1'], 3);
  rechaza(celebrada, { tipo: 'celebrar', actor: operador });
});
