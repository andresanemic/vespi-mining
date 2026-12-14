import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asignadosV2, brechasV2, cartasV2, cierresV2, desviosV2, evaluacionesInstructorV2, fichasV2, interesesV2,
  FECHA_MAQUETA, lecturasV2, materialesV2, necesidadesV2, observacionesV2, perfilesV2, recibosV2, solicitudesV2, vencimientosV2,
  calidadV2, hechosV2, personasV2,
// @ts-expect-error Node runs the lab tests directly from TypeScript.
} from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { abeja, estaciones, lugar, lugarPorTipo, personasPorPrograma, porCelebrar, porEstacion, programasDe, proximoPaso } from './camino.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estadoInicial, reducir, restaurar, serializar } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { operadoresDe } from './indicadores.ts';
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
const quieto: EstadoMaqueta = { ...estado, pases: [], materiales: [], necesidades: [], solicitudes: [] };

test('la ruta ubica a la persona: alcanzada, actual, siguiente y futura', () => {
  const ruta = estaciones('alumno-1', estado);
  assert.deepEqual(ruta.map(e => [e.id, e.estado]), [['inicia', 'alcanzada'], ['puedo', 'actual'], ['mas', 'siguiente'], ['avanza', 'futura']]);
  assert.ok(ruta[0].certificadoId && ruta[1].certificadoId);
  assert.equal(ruta[2].certificadoId, undefined);
  assert.match(ruta[2].falta ?? '', /Más/);
  assert.deepEqual(estaciones('sin-certificaciones', estado).map(e => e.estado), ['siguiente', 'futura', 'futura', 'futura']);
  assert.deepEqual(lugar('alumno-1', estado), { texto: 'Vas en Puedo', etapas: '2 de 4 programas' });
  assert.deepEqual(lugar('sin-certificaciones', estado), { texto: 'Empiezas en Inicia', etapas: '0 de 4 programas' });
});

test('el próximo paso guía con una frase y, como mucho, una acción', () => {
  const conVencimiento = proximoPaso('alumno-1', estado);
  assert.match(conVencimiento.frase, /vence en 16 días\. Renuévala con tiempo\.$/);
  assert.equal(conVencimiento.accion?.etiqueta, 'Renovar');
  assert.match(conVencimiento.accion?.destino ?? '', /^renovar:/);
  const alDia = proximoPaso('alumno-1', quieto);
  assert.equal(alDia.frase, 'Estás al día. Tu próximo paso es la evaluación de Más.');
  assert.equal(alDia.accion?.destino, 'solicitar');
  assert.doesNotMatch(conVencimiento.frase + alDia.frase, /[Hh]ándicap|!/);
});

test('la abeja cambia con el momento y la celebración manda', () => {
  assert.equal(abeja('alumno-1', estado), 'saludo');
  assert.equal(abeja('alumno-1', quieto), 'pausa');
  assert.equal(abeja('alumno-1', quieto, true), 'celebracion');
  const enCurso = solicitudesV2.find((s: { decision?: { estado: string }; recibo: { pasos: { fecha?: string }[] } }) => s.decision?.estado === 'aceptada' && !s.recibo.pasos[2].fecha);
  if (enCurso) assert.equal(abeja(enCurso.recibo.alumnoId, { ...quieto, solicitudes: [enCurso] }), 'lupa');
});

test('la jefatura ve cuántas personas hay en cada estación, sin nombres', () => {
  const conteo = porEstacion(estado, 'Transporte');
  assert.deepEqual(Object.keys(conteo), ['sinEstacion', 'inicia', 'puedo', 'mas', 'avanza']);
  assert.equal(Object.values(conteo).reduce((a: number, b) => a + (b as number), 0), operadoresDe('Transporte').length);
});

test('la celebración de una estación ocurre una sola vez y sobrevive a guardar y restaurar', () => {
  const estado = estadoInicial();
  assert.equal(porCelebrar('alumno-1', estado), false, 'la estación de partida no se celebra');
  const atras = { ...estado, celebradas: { 'alumno-1': 1 } };
  assert.equal(porCelebrar('alumno-1', atras), true);
  const { estado: despues, error } = reducir(atras, { tipo: 'celebrar', actor: { rol: 'operador', personaId: 'alumno-1' } });
  assert.equal(error, null);
  assert.equal(porCelebrar('alumno-1', despues), false);
  assert.equal(porCelebrar('alumno-1', restaurar(serializar(despues))), false);
});

test('cada persona elige su imagen de perfil: un arquetipo de Vespi o una foto propia', () => {
  const estado = estadoInicial();
  const actor = { rol: 'operador' as const, personaId: 'alumno-1' };
  const conArquetipo = reducir(estado, { tipo: 'elegirAvatar', valor: 'conectora', actor });
  assert.equal(conArquetipo.error, null);
  assert.equal(conArquetipo.estado.avatares['alumno-1'], 'conectora');
  const foto = 'data:image/jpeg;base64,' + 'A'.repeat(64);
  const conFoto = reducir(conArquetipo.estado, { tipo: 'elegirAvatar', valor: foto, actor });
  assert.equal(conFoto.estado.avatares['alumno-1'], foto);
  assert.equal(restaurar(serializar(conFoto.estado)).avatares['alumno-1'], foto);
  for (const valor of ['inventado', 'data:text/html;base64,AAAA', 'data:image/jpeg;base64,' + 'A'.repeat(400_000)])
    assert.equal(reducir(estado, { tipo: 'elegirAvatar', valor, actor }).error, 'Elige una imagen de la lista o sube una foto JPG, PNG o WebP.');
});

test('una etapa sin certificado propio no se muestra como alcanzada, y cada estación lleva el sentido que le dio Francisco', () => {
  const validado = (r: { pasos: { fecha?: string }[] }) => !!r.pasos[2].fecha;
  const soloAvanza = recibosV2.find((r: { programa: string; alumnoId: string; id: string; pasos: { fecha?: string }[] }) => r.programa === 'Avanza' && validado(r) &&
    !recibosV2.some((o: { alumnoId: string; id: string; pasos: { fecha?: string }[] }) => o.alumnoId === r.alumnoId && o.id !== r.id && validado(o)));
  assert.ok(soloAvanza, 'los datos de partida traen a alguien con un solo certificado, de Avanza');
  const ruta = estaciones(soloAvanza.alumnoId, estado);
  assert.deepEqual(ruta.map(e => e.estado), ['sin-certificado', 'sin-certificado', 'sin-certificado', 'actual']);
  assert.equal(ruta[0].certificadoId, undefined);
  assert.match(ruta[0].falta ?? '', /No tienes un certificado de Inicia/);
  assert.doesNotMatch(ruta.map(e => e.falta ?? '').join(' '), /salt/i, 'la app nunca dice que alguien saltó una etapa');
  assert.equal(ruta[3].certificadoId, soloAvanza.id);
  assert.equal(lugar(soloAvanza.alumnoId, estado).etapas, '1 de 4 programas', 'cuentan las etapas con certificado propio');
  assert.deepEqual(estaciones('alumno-1', estado).map(e => e.sentido), ['operadores nuevos', 'reinstrucciones', 'suma equipos', 'suma nuevas tecnologías']);
  assert.deepEqual(estaciones('alumno-1', estado).map(e => e.estado), ['alcanzada', 'actual', 'siguiente', 'futura']);
});

test('el próximo paso elige la renovación que vence antes, no la primera guardada', () => {
  const dia = (n: number) => new Date(Date.parse(FECHA_MAQUETA) + n * 86_400_000).toISOString();
  const dos = { ...estado, pases: estado.pases.map(p => p.reciboId === 'certificado-001' ? { ...p, vence: dia(20) } : p.reciboId === 'certificado-002' ? { ...p, vence: dia(5) } : p) };
  assert.ok(dos.pases.findIndex(p => p.reciboId === 'certificado-001') < dos.pases.findIndex(p => p.reciboId === 'certificado-002'), 'la más lejana está guardada primero');
  const paso = proximoPaso('alumno-1', dos);
  assert.match(paso.frase, /vence en 5 días/);
  assert.equal(paso.accion?.destino, 'renovar:certificado-002');
});

test('el turno de un trámite se lee del recibo vigente: tras la validación ya no figura en curso', () => {
  const operador = { rol: 'operador', personaId: 'alumno-1' } as const;
  const instructor = { rol: 'instructor', personaId: 'instructor' } as const;
  const jefatura = { rol: 'jefatura', personaId: 'jefatura' } as const;
  let actual = estadoInicial();
  const aplicar = (accion: Parameters<typeof reducir>[1]) => {
    const resultado = reducir(actual, accion);
    assert.equal(resultado.error, null, JSON.stringify(accion));
    actual = resultado.estado;
  };
  aplicar({ tipo: 'pedir', actor: operador, programa: 'Más', equipo: 'CAEX serie E', tema: 'Evaluación en CAEX serie E' });
  const reciboId = actual.solicitudes.at(-1)!.recibo.id;
  aplicar({ tipo: 'responderSolicitud', actor: instructor, reciboId, decision: 'aceptada' });
  assert.equal(abeja('alumno-1', actual), 'lupa', 'con la evaluación aceptada, está en curso');
  for (const etapa of ['teorica', 'practica'] as const) for (let paso = 1; paso <= 5; paso++) aplicar({ tipo: 'completarPasoEtapa', actor: instructor, reciboId, etapa, paso });
  aplicar({ tipo: 'certificar', actor: instructor, reciboId });
  aplicar({ tipo: 'validar', actor: jefatura, reciboId });
  assert.notEqual(abeja('alumno-1', actual), 'lupa', 'validada, ya no está en curso');
});

// ── La segunda vista, «por tipo» ─────────────────────────────────
test('por tipo: cada programa dice si la persona tiene certificado, sin estados de orden', () => {
  const e = estadoInicial();
  const lista = programasDe('alumno-1', e);
  assert.deepEqual(lista.map((p: { nombre: string }) => p.nombre), ['Inicia', 'Puedo', 'Más', 'Avanza']);
  assert.deepEqual(lista.map((p: { certificadoId?: string }) => Boolean(p.certificadoId)), [true, true, false, false]);
  assert.deepEqual(lista.map((p: { sentido: string }) => p.sentido), ['operadores nuevos', 'reinstrucciones', 'suma equipos', 'suma nuevas tecnologías']);
  assert.ok(lista.every((p: object) => !('estado' in p) && !('falta' in p)), 'ni «siguiente» ni «futura»: no hay orden');
  assert.deepEqual(lugarPorTipo('alumno-1', e), { texto: 'Tienes 2 de 4 programas', lista: 'Inicia y Puedo' });
});

test('por tipo: quien no tiene ninguno y quien tiene uno solo se dicen sin «empieza» ni «va en»', () => {
  const e = estadoInicial();
  const sinNada = personasV2.find((p: { id: string; rol: string; area: string }) => p.rol === 'operador' && p.area === 'Transporte' &&
    !programasDe(p.id, e).some((x: { certificadoId?: string }) => x.certificadoId))!;
  assert.deepEqual(lugarPorTipo(sinNada.id, e), { texto: 'Aún sin programas', lista: 'Aún sin programas' });
  const todos = personasV2.filter((p: { rol: string; area: string }) => p.rol === 'operador' && p.area === 'Transporte').map((p: { id: string }) => lugarPorTipo(p.id, e).texto);
  assert.ok(todos.every((t: string) => !/Vas en|Va en|Empie|etapa/i.test(t)));
  assert.ok(todos.some((t: string) => t === 'Tienes 1 de 4 programas'));
});

test('por tipo: el área se cuenta por programa; una persona está en cada programa que tiene', () => {
  const e = estadoInicial();
  const porPrograma = personasPorPrograma(e, 'Transporte');
  assert.ok(porPrograma.inicia.some((p: { id: string }) => p.id === 'alumno-1') && porPrograma.puedo.some((p: { id: string }) => p.id === 'alumno-1'), 'Eliana aparece en Inicia y en Puedo');
  assert.ok(!porPrograma.mas.some((p: { id: string }) => p.id === 'alumno-1'));
  for (const lista of Object.values(porPrograma) as { grupo: number; nombre: string }[][]) {
    assert.deepEqual(lista, [...lista].sort((a, b) => a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es')), 'por grupo y nombre, nunca de mejor a peor');
  }
});
