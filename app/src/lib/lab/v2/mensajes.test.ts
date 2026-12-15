import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { EXACTOS, mensaje } from './mensajes.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, personasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { ARQUETIPOS, estadoInicial, motivoNoPuedeCertificar, reducir } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { AYUDAS, entradasGuia, pasosBienvenida } from './guia.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { senalesPara } from './senales.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { estaciones, lugar, lugarDe, lugarPorTipo, programasDe, proximoPaso, SENTIDOS } from './camino.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { cumplidoYAtencion, pendientes } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { datosTarjeta, textoHojaTarjeta } from './tarjeta.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { elegibilidad } from './beneficios.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { habilidades } from './indice.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { validarArchivo } from './material.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { camposEtapa, errores, titulosEtapa } from '../colaboracion.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar } from '../three-step.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { programas as sentidosV1 } from '../minera-fixtures.ts';
import type { EstadoMaqueta } from './tipos';

// What reads as Spanish: an accent, ñ, ¿ or ¡, or a frequent Spanish word, outside the fictitious names and the programs.
const NOMBRES = new Set([...personasV2.flatMap((p: { nombre: string }) => p.nombre.split(/\s+/)), 'Inicia', 'Puedo', 'Más', 'Avanza', 'CAEX', 'RUT', 'VM']);
const FRECUENTES = new Set(`de del la las el los que y en con para por una unos unas tu tus su sus es esta este estos estas al se lo le les sin pero
  como cuando desde hasta hoy hay muy ya mas tambien todo todos toda todas nada otro otra cada entre sobre dias dia mes tiene tienes puedes
  solicitud certificado firma equipo grupo programa persona personas operador jefatura alumnos vigente pendiente ene abr ago dic`.split(/\s+/));
const IGUALES = new Set(['General']);
const sinTilde = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
function espanolEn(texto: string): string[] {
  const hallado: string[] = [];
  if (/[¿¡]/.test(texto)) hallado.push('¿¡');
  for (const palabra of texto.match(/\p{L}+/gu) ?? []) {
    if (NOMBRES.has(palabra)) continue;
    if (/[áéíóúüñ]/i.test(palabra) || FRECUENTES.has(sinTilde(palabra.toLowerCase()))) hallado.push(palabra);
  }
  return hallado;
}

/** The messages the logic writes whole in its source: every `throw new Error('…')`, every `exigir(…, '…')` and every
 * `texto(…, '…')` of src/lib/lab, read from the files so that a new one cannot slip by. */
function mensajesEscritos(): Set<string> {
  const carpeta = new URL('../', import.meta.url);
  const archivos = readdirSync(carpeta, { recursive: true }).map(String)
    .filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const encontrados = new Set<string>();
  for (const archivo of archivos) {
    const fuente = readFileSync(new URL(archivo.replaceAll('\\', '/'), carpeta), 'utf8');
    for (const [, texto] of fuente.matchAll(/throw new Error\('((?:[^'\\]|\\.)+)'\)/g)) encontrados.add(texto);
    for (const [, texto] of fuente.matchAll(/exigir\([\s\S]*?,\s*'((?:[^'\\]|\\.)+)'\s*\)/g)) encontrados.add(texto);
    for (const [, texto] of fuente.matchAll(/\btexto\([^;]*?,\s*'((?:[^'\\]|\\.)+)'/g)) encontrados.add(texto);
    for (const [, texto] of fuente.matchAll(/return '((?:[^'\\]|\\.)+\.)';/g)) encontrados.add(texto);
  }
  return encontrados;
}

/** What the logic builds for the screen from the seed data and from a visit: guide, welcome, signals, path, pending
 * rows, card, benefits, skills, and the seed texts the screens show. */
function textosDePantalla(estado: EstadoMaqueta): Set<string> {
  const textos = new Set<string>();
  const sumar = (...valores: (string | null | undefined)[]) => { for (const v of valores) if (v && /\p{L}/u.test(v)) textos.add(v); };
  for (const { termino, texto } of Object.values(AYUDAS) as { termino: string; texto: string }[]) sumar(termino, texto);
  for (const persona of personasV2 as { id: string; rol: 'operador' | 'instructor' | 'jefatura'; nombre: string }[]) {
    for (const paso of pasosBienvenida(persona.rol, persona.nombre.split(' ')[0])) sumar(paso.titulo, paso.texto);
    for (const entrada of entradasGuia(persona.id, estado)) sumar(entrada.titulo, entrada.texto);
    for (const senal of senalesPara(persona.id, estado, FECHA_MAQUETA)) sumar(senal.frase, senal.porQue);
    for (const fila of pendientes(estado, persona.rol, persona.id)) sumar(fila.texto, fila.estado);
    const tarjeta = datosTarjeta(persona.id, estado);
    if (tarjeta) { sumar(tarjeta.linea); for (const linea of textoHojaTarjeta(persona.id, estado)) sumar(linea); }
    const propia = elegibilidad(persona.id, estado, FECHA_MAQUETA);
    if (propia) sumar(...propia.cumple, ...propia.falta);
    if (persona.rol !== 'operador') continue;
    for (const e of estaciones(persona.id, estado)) sumar(e.sentido, e.falta);
    const { texto, etapas } = lugar(persona.id, estado);
    sumar(texto, etapas, lugarDe(persona.id, estado), lugarPorTipo(persona.id, estado).texto, lugarPorTipo(persona.id, estado).lista);
    for (const p of programasDe(persona.id, estado)) sumar(p.sentido);
    const paso = proximoPaso(persona.id, estado);
    sumar(paso.frase, paso.accion?.etiqueta);
    const { bloqueadas } = habilidades(persona.id, estado);
    for (const h of bloqueadas) sumar(h.requisito);
  }
  for (const area of ['Transporte', 'Carguío', 'Servicios', 'Perforación'] as const) for (const a of cumplidoYAtencion(estado, area).atencion) sumar(a.texto);
  for (const recibo of estado.recibos) sumar(motivoNoPuedeCertificar(estado, recibo));
  for (const [, , etiqueta] of ARQUETIPOS) sumar(etiqueta);
  sumar(...SENTIDOS, ...camposEtapa, ...titulosEtapa, ...Object.values(sentidosV1) as string[]);
  // The seed texts the screens show.
  for (const a of estado.anuncios) sumar(a.texto, a.tipo);
  for (const b of Object.values(estado.brechas)) sumar(b.texto);
  for (const c of Object.values(estado.calidad)) sumar(c.motivo);
  for (const c of estado.cierres) sumar(c.motivo);
  for (const f of estado.fichas) { sumar(f.historia, ...f.estudios, ...f.documentos.map(d => d.titulo)); for (const c of f.cv) sumar(c.periodo, c.cargo); }
  for (const m of estado.materiales) sumar(m.titulo);
  for (const d of estado.desvios) sumar(d.texto);
  for (const e of estado.evaluacionesInstructor) sumar(e.anotacion);
  for (const o of estado.observaciones) sumar(o.texto, o.tipo);
  for (const c of estado.cartas) sumar(c.texto);
  for (const n of estado.necesidades) sumar(n.titulo, n.descripcion, n.tema);
  for (const i of estado.intereses) sumar(i.nota);
  return textos;
}

/** The same screen texts after a visit has moved the state: a request signed, accepted, certified and validated. */
function estadoDeUnaVisita(): EstadoMaqueta {
  let estado = estadoInicial();
  const paso = (accion: Record<string, unknown>, rol: string, personaId: string) => {
    const r = reducir(estado, { ...accion, actor: { rol, personaId } } as never);
    if (!r.error) estado = r.estado;
    return r.error;
  };
  paso({ tipo: 'pedir', programa: 'Avanza', equipo: 'CAEX serie E', tema: 'Evaluación de operación en transporte' }, 'operador', 'alumno-1');
  paso({ tipo: 'confirmarLectura', id: 'freno-servicio' }, 'operador', 'alumno-1');
  return estado;
}

test('every thrown error and every screen-facing string of src/lib/lab has an English text', () => {
  const faltan: string[] = [];
  const revisar = (texto: string, origen: string) => {
    const ingles = mensaje(texto, 'en');
    const espanol = espanolEn(ingles);
    // A text made only of proper names (a program, a person) or of words both languages share stays as it is.
    const igualEnIngles = (texto.match(/\p{L}+/gu) ?? []).every(p => NOMBRES.has(p) || IGUALES.has(p));
    if ((ingles === texto && !igualEnIngles) || espanol.length) faltan.push(`${origen}: «${texto}» → «${ingles}»${espanol.length ? ' (' + espanol.join(', ') + ')' : ''}`);
  };
  for (const texto of mensajesEscritos()) revisar(texto, 'written');
  for (const texto of Object.values(errores) as string[]) revisar(texto, 'colaboracion');
  const archivo = validarArchivo('a.txt', 'text/plain', 10);
  if (!archivo.ok) revisar(archivo.error, 'validarArchivo');
  // Built at run time: the turn error of the three-step model, for each role.
  const inicial = estadoInicial().recibos.find((r: { pasos: { fecha?: string }[] }) => !r.pasos[0].fecha) ?? estadoInicial().recibos[0];
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    try { avanzar({ ...inicial, pasos: inicial.pasos.map((p: object) => ({ ...p, fecha: undefined })) as typeof inicial.pasos }, rol === 'operador' ? 'jefatura' : 'operador', FECHA_MAQUETA); }
    catch (error) { revisar((error as Error).message, 'three-step'); }
  }
  for (const texto of textosDePantalla(estadoInicial())) revisar(texto, 'seed');
  for (const texto of textosDePantalla(estadoDeUnaVisita())) revisar(texto, 'visit');
  assert.deepEqual([...new Set(faltan)], [], `${new Set(faltan).size} texts without English`);
});

test('an English text is never the Spanish one, and never reads as Spanish', () => {
  const malos = Object.entries(EXACTOS as Record<string, string>).filter(([es, en]) => en === es || espanolEn(en).length);
  assert.deepEqual(malos, []);
  assert.equal(mensaje('Elige un programa.', 'es'), 'Elige un programa.', 'in Spanish the text comes back as it is');
  assert.equal(mensaje('Un texto que nadie escribió', 'en'), 'Un texto que nadie escribió', 'an unknown text comes back unchanged');
});

test('the glossary keeps «Slot» for a crew slot: an English text says it only where the Spanish says «Cupo»', () => {
  const choques = Object.entries(EXACTOS as Record<string, string>).filter(([es, en]) => /\bslots?\b/i.test(en) && !/\bcupos?\b/i.test(es));
  assert.deepEqual(choques, []);
});
