// npm run build && node tests/lab-english.mjs --built [--caso="part|other part"] [--sin-pares]
// The English walk of Vespi Mining. It opens the app in English, goes through every section of every role, every sheet
// a section opens, the forms with their errors and the flows that sign, and fails if any visible text, or an
// aria-label, title, alt or placeholder, or the value already written in a field, still reads as Spanish. Spanish means: a
// word with an accent, ñ, ¿ or ¡, or a word of the app's own Spanish dictionary (with the Spanish-only month names),
// outside a closed list of the fictitious names and the four programs. It also repeats in English the 320 px checks for cut words and short labels,
// and adds the language cases: first paint in es-CL, the selector's accessible name and switching mid-visit.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { once } from 'node:events';
import { readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import next from 'next';
import { chromium, devices, webkit } from 'playwright';
// The chain is simulated in these walks, with each role's passkey already made: a signature is one tap, as
// these cases were written. The passkey cases and the real wallet live in tests/lab-firmas.mjs.
import { conCadenaSimulada } from './cadena-simulada.mjs';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';
import { personasV2 } from '../src/lib/lab/v2/datos.ts';
import { EXACTOS } from '../src/lib/lab/v2/mensajes.ts';
import { ETIQUETAS } from '../src/lib/lab/v2/etiquetas.ts';

assert.ok(process.argv.includes('--built'), 'Run npm run build and try again with --built.');
const pantallas = 'src/app/(lab)';
const build = await stat(new URL('../.next/BUILD_ID', import.meta.url));
for (const directorio of [pantallas, 'src/lib/lab', 'src/lib/i18n.ts']) {
  const fuente = new URL('../' + directorio + (directorio.endsWith('.ts') ? '' : '/'), import.meta.url);
  assert.ok(existsSync(fuente), 'Missing ' + directorio);
  const archivos = directorio.endsWith('.ts') ? [''] : await readdir(fuente, { recursive: true });
  for (const archivo of archivos) {
    const info = await stat(new URL(archivo, fuente));
    if (info.isFile()) assert.ok(build.mtimeMs >= info.mtimeMs, 'Build again: ' + (archivo || directorio));
  }
}

const soloCaso = process.argv.find(a => a.startsWith('--caso='))?.slice(7);
const sinPares = process.argv.includes('--sin-pares');
const elegido = nombre => !soloCaso || soloCaso.split('|').some(parte => nombre.includes(parte));
const casos = [];
// Each phone case also runs in WebKit with the iPhone 13 mini profile, as in the Spanish suite.
const caso = (nombre, anchos, fn, { webkit = true, motivo = '' } = {}) => casos.push({ nombre, anchos, fn, webkit, motivo });
const soloChromium = motivo => ({ webkit: false, motivo });
const ALTO = { 1280: 800, 1440: 900, 1920: 1080 };

// ── What counts as Spanish ────────────────────────────────────────────────────────────────────────────────────────
// The closed list: every fictitious first and last name of the seed data, the four programs (proper names, glossary),
// and the brand. Case-sensitive: «Más» the program is allowed, «más» the adverb is not.
const PERMITIDAS = [...new Set([
  ...personasV2.flatMap(p => p.nombre.split(/\s+/)),
  'Inicia', 'Puedo', 'Más', 'Avanza', 'Vespi', 'RUT', 'CAEX', 'Stellar',
])];
// The Spanish words come from the app's own Spanish dictionary, not from a hand-made list: the `es` copy of every screen
// under (lab) (a `const es = {…}` object, an `es: {…}` entry, or the Spanish side of a `lang === 'es' ? … : …`), the
// texts of the logic (the keys of EXACTOS) and the seed data (the keys of ETIQUETAS). Property keys and one-word
// lowercase identifiers (a class name, a state, a field) are code, not text, and are left out.
function textosEspanoles() {
  const textos = [...Object.keys(EXACTOS), ...Object.values(ETIQUETAS).flatMap(Object.keys)];
  const literales = trozo => [...trozo.matchAll(/'((?:[^'\\\n]|\\.)*)'(?!\s*:)|"((?:[^"\\\n]|\\.)*)"(?!\s*:)|`((?:[^`\\]|\\.)*)`/g)]
    .map(m => (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' '))
    .filter(t => !/^[\p{Ll}\d]+(?:[-_./:][\p{Ll}\d]+)*$/u.test(t) && !/[{}<>=;]/.test(t));
  // The text of a balanced { … } opening at `desde`, skipping braces inside strings.
  const bloque = (fuente, desde) => {
    let nivel = 0, i = desde, cadena = null;
    for (; i < fuente.length; i++) {
      const c = fuente[i];
      if (cadena) { if (c === '\\') i++; else if (c === cadena) cadena = null; continue; }
      if (c === "'" || c === '"' || c === '`') cadena = c;
      else if (c === '{') nivel++;
      else if (c === '}' && --nivel === 0) break;
    }
    return fuente.slice(desde, i + 1);
  };
  const carpeta = new URL('../src/app/(lab)/', import.meta.url);
  for (const archivo of readdirSync(carpeta, { recursive: true }).map(String).filter(f => /\.tsx?$/.test(f))) {
    const fuente = readFileSync(new URL(archivo.replaceAll('\\', '/'), carpeta), 'utf8');
    for (const m of fuente.matchAll(/(?:\bconst es\b[^=\n]*=\s*|\bes\s*:\s*)\{/g)) textos.push(...literales(bloque(fuente, m.index + m[0].length - 1)));
    for (const m of fuente.matchAll(/lang === '(es|en)' \? ('(?:[^'\\]|\\.)*') : ('(?:[^'\\]|\\.)*')/g)) textos.push(...literales(m[1] === 'es' ? m[2] : m[3]));
  }
  return textos;
}
const sinTildes = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Words that read the same in English, so they are no evidence of Spanish. Read once (2026-12-15) from the words the
// Spanish and the English copies share, plus the English words found reading the whole Spanish list (and «ve», of «I’ve»),
// and closed here: a Spanish word pasted into an English copy is still found.
const EN_LOS_DOS = new Set(`a active app area areas cv decide decides decimal describe digital docx e final has ideas instructor jpg m mb
  me no panel pdf personal png radio series visible webp word base control dice ha pie son solo van ve vista`.split(/\s+/));
// The month names, full and abbreviated, that Spanish writes and English does not (ene, abr, ago, dic, enero…).
const mesesDe = locale => [...Array(12).keys()].flatMap(m => ['long', 'short'].map(month => sinTildes(new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }).format(Date.UTC(2026, m, 15))).replace(/\.$/, '')));
const MESES_ES = mesesDe('es-CL').filter(mes => !mesesDe('en-US').includes(mes));
const FRECUENTES = [...new Set([...textosEspanoles().flatMap(t => t.match(/\p{L}+/gu) ?? []).map(sinTildes), ...MESES_ES])].filter(p => !EN_LOS_DOS.has(p));
assert.ok(FRECUENTES.length > 400 && ['cancelar', 'autorizaciones', 'ene', 'dic'].every(p => FRECUENTES.includes(p)), 'the Spanish dictionary was read');

/** Spanish found on screen, or in the attributes a screen reader reads, inside the given roots (default: the page). */
async function espanol(pagina, raices = ['body']) {
  return pagina.evaluate(({ raices, permitidas, frecuentes }) => {
    const permitida = new Set(permitidas);
    const comun = new Set(frecuentes);
    const sinTilde = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const hallazgos = new Set();
    const revisar = (texto, origen) => {
      if (!texto) return;
      // An email address is data, not language (eliana@faena-ejemplo.cl).
      texto = texto.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' ');
      // A date with the month as a number reads both ways (07-12-2026): it must carry the month in letters.
      for (const fecha of texto.match(/\b\d{1,2}\u2060?[-/]\u2060?\d{1,2}\u2060?[-/]\u2060?\d{2,4}\b/g) ?? []) hallazgos.add(`${origen}: date «${fecha}»`);
      if (/[¿¡]/.test(texto)) hallazgos.add(`${origen}: «${texto.trim().slice(0, 60)}»`);
      for (const palabra of texto.match(/\p{L}+/gu) ?? []) {
        if (permitida.has(palabra)) continue;
        // Short all-capital tokens are codes (EN, ES, PDF, VM): not words.
        if (palabra.length <= 4 && palabra === palabra.toUpperCase()) continue;
        const tilde = /[áéíóúüñÁÉÍÓÚÜÑ]/.test(palabra);
        if (tilde || comun.has(sinTilde(palabra.toLowerCase()))) {
          const i = texto.indexOf(palabra);
          hallazgos.add(`${origen}: «${palabra}» in «${texto.slice(Math.max(0, i - 30), i + palabra.length + 30).replace(/\s+/g, ' ').trim()}»`);
        }
      }
    };
    // What is marked as Spanish on purpose (the selector's «Español», in lang="es") is not English text out of place.
    const enEspanol = [...document.body.querySelectorAll('[lang="es"]')];
    const antes = enEspanol.map(n => n.style.display);
    enEspanol.forEach(n => { n.style.display = 'none'; });
    const nodos = raices.flatMap(r => [...document.querySelectorAll(r)]);
    for (const raiz of nodos) {
      revisar(raiz.innerText, 'text');
      // The glossary: RUT is explained the first time it shows.
      const rut = raiz.innerText.search(/\bRUT\b/);
      if (rut >= 0 && !raiz.innerText.startsWith('RUT (Chilean ID number)', rut)) hallazgos.add('glossary: the first «RUT» is not «RUT (Chilean ID number)»');
      for (const n of [raiz, ...raiz.querySelectorAll('*')].filter(n => !n.closest('body [lang="es"]'))) {
        for (const atributo of ['aria-label', 'title', 'alt', 'placeholder']) {
          const valor = n.getAttribute(atributo);
          if (valor) revisar(valor, atributo);
        }
        // What a field already holds when the screen opens is read too (a comment written before, a default).
        if ((n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && /^(text|search)?$/.test(n.getAttribute('type') ?? ''))) && n.value) revisar(n.value, 'field value');
      }
    }
    enEspanol.forEach((n, i) => { n.style.display = antes[i]; });
    if (raices.includes('body')) revisar(document.title, 'document title');
    return [...hallazgos];
  }, { raices, permitidas: PERMITIDAS, frecuentes: FRECUENTES });
}
// EN_INVENTARIO=1 lists every finding of a case instead of stopping at the first screen: for building, not for the record.
const inventario = process.env.EN_INVENTARIO === '1';
/** The same reading, for text outside the page: a PDF, or what a canvas drew. */
function espanolDe(texto, donde) {
  const permitida = new Set(PERMITIDAS);
  const comun = new Set(FRECUENTES);
  const hallados = [];
  for (const fecha of texto.match(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g) ?? []) hallados.push(`${donde}: date «${fecha}»`);
  for (const palabra of texto.match(/\p{L}+/gu) ?? []) {
    if (permitida.has(palabra) || (palabra.length <= 4 && palabra === palabra.toUpperCase())) continue;
    if (/[áéíóúüñÁÉÍÓÚÜÑ¿¡]/.test(palabra) || comun.has(palabra.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) hallados.push(`${donde}: «${palabra}»`);
  }
  return [...new Set(hallados)];
}
/** The text of a PDF made with pdf-lib's standard fonts (WinAnsi), page by page. */
async function textoDePdf(bytes) {
  const doc = await PDFDocument.load(bytes);
  let texto = (doc.getTitle() ?? '') + '\n';
  for (const pagina of doc.getPages()) {
    const contenidos = pagina.node.Contents();
    const flujos = contenidos instanceof PDFArray ? contenidos.asArray().map(ref => pagina.doc.context.lookup(ref)) : [contenidos];
    for (const flujo of flujos) {
      const crudo = flujo instanceof PDFRawStream ? decodePDFRawStream(flujo).decode() : flujo.getContents();
      for (const [, hex] of Buffer.from(crudo).toString('latin1').matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) texto += Buffer.from(hex, 'hex').toString('latin1') + ' ';
    }
    texto += '\n';
  }
  return texto;
}

async function sinEspanol(pagina, donde, raices) {
  const hallados = await espanol(pagina, raices);
  if (inventario) { for (const h of hallados) console.log(`INV ${donde} | ${h}`); return; }
  assert.deepEqual(hallados, [], `Spanish in English, ${donde}:\n  ${hallados.join('\n  ')}`);
}

// ── Navigation helpers ────────────────────────────────────────────────────────────────────────────────────────────
async function abrir(pagina, origen, query = '') {
  await pagina.goto(origen + '/' + (query ? '?' + query.replace(/^\?/, '') : ''));
  await pagina.locator('[data-maqueta-lista]').waitFor();
}
const en = (query = '') => 'lang=en' + (query ? '&' + query.replace(/^\?/, '') : '');
// The first-visit question is answered «no» when a case looks at the screen of someone who already knows it.
async function yaLaConoce(pagina) {
  const botones = pagina.locator('aside.m2-bienvenida .m2-bienvenida-acciones button');
  if (await botones.count() === 2 && !(await pagina.locator('aside.m2-bienvenida[data-guiando]').count())) {
    await botones.nth(1).click();
    await pagina.locator('aside.m2-bienvenida').waitFor({ state: 'detached' });
  }
}
const dosCuadros = pagina => pagina.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
async function cerrarHoja(pagina) {
  const hoja = pagina.locator('dialog[open]');
  if (!(await hoja.count())) return;
  await hoja.locator('[data-cerrar-hoja]').first().click();
  await hoja.waitFor({ state: 'detached' }).catch(() => {});
}
/** Submits every form of the open sheet (or of the main area) as it is, so each validation error shows; then checks. */
async function erroresDe(pagina, donde, dentro = 'dialog[open]') {
  const formularios = pagina.locator(`${dentro} form`);
  const n = await formularios.count();
  for (let i = 0; i < n; i++) {
    const enviar = formularios.nth(i).locator('button[type="submit"]').first();
    if (!(await enviar.count()) || !(await enviar.isVisible()) || await enviar.isDisabled()) continue;
    await enviar.click();
    await dosCuadros(pagina);
    if (!(await pagina.locator(dentro).count())) break;
    await sinEspanol(pagina, `${donde}, after submitting form ${i + 1} as it is`);
  }
}

const SECCIONES = {
  operador: ['inicio', 'instruccion', 'autorizaciones', 'perfil', 'mensajes', 'necesidades', 'anuncios'],
  instructor: ['inicio', 'alumnos', 'documentos', 'perfil', 'mensajes', 'observaciones', 'necesidades', 'anuncios'],
  jefatura: ['inicio', 'validar', 'equipo', 'perfil', 'necesidades', 'anuncios'],
};
const CAPA = { operador: '(b)', instructor: '(c)', jefatura: '(d)' };

/** Every sheet a section opens, checked where it opens: each row, text action or link of the section is clicked once;
 * a click that opens a sheet (by address or by the screen's own state) is checked as it is and after submitting its
 * forms as they are, and then closed. Two sheets of each kind are enough to see each kind. */
async function hojasDe(pagina, origen, rol, seccion) {
  const marcar = () => pagina.locator('.m2-main').evaluate(main => [...main.querySelectorAll('button, a[href^="?"], label.m2-subir')]
    .filter(n => n.getClientRects().length && !n.closest('dialog, aside.m2-bienvenida, details:not([open]) > :not(summary)') && !n.disabled && n.getAttribute('type') !== 'submit')
    .map((n, i) => { n.setAttribute('data-en-candidato', String(i)); return String(i); }));
  await abrir(pagina, origen, en(`rol=${rol}&seccion=${seccion}`));
  await yaLaConoce(pagina);
  const candidatos = await marcar();
  const vistos = new Map();
  const vistas = [];
  for (const id of candidatos) {
    const nodo = pagina.locator(`[data-en-candidato="${id}"]`);
    if (!(await nodo.count()) || !(await nodo.isVisible().catch(() => false))) continue;
    const etiqueta = (await nodo.innerText().catch(() => '')).trim().slice(0, 30);
    await nodo.click({ timeout: 3000 }).catch(() => {});
    await dosCuadros(pagina);
    const hoja = pagina.locator('dialog[open]');
    if (await hoja.count()) {
      const detalle = new URL(pagina.url()).searchParams.get('detalle');
      const tipo = detalle ? detalle.split(':')[0] : 'estado:' + etiqueta;
      if ((vistos.get(tipo) ?? 0) < 2) {
        vistos.set(tipo, (vistos.get(tipo) ?? 0) + 1);
        const donde = `${rol} · ${seccion} · sheet ${detalle ?? '«' + etiqueta + '»'}`;
        vistas.push(donde);
        await sinEspanol(pagina, donde);
        await erroresDe(pagina, donde);
      }
      for (let i = 0; i < 3 && await pagina.locator('dialog[open]').count(); i++) await cerrarHoja(pagina);
    }
    // A click that left the section (a row that leads elsewhere) comes back.
    const ahora = new URL(pagina.url()).searchParams;
    if ((ahora.get('seccion') ?? 'inicio') !== seccion || ahora.get('rol') !== rol) {
      await abrir(pagina, origen, en(`rol=${rol}&seccion=${seccion}`));
      await marcar();
    }
  }
  return vistas;
}

// ── (a) The frame, sign-in, selector and what is shared ───────────────────────────────────────────────────────────
caso('(a) sign-in: each step and each error in English', [320, 390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en());
  await sinEspanol(pagina, 'sign-in, email step');
  await pagina.locator('form button[type="submit"]').click();
  await pagina.locator('.m2-error').waitFor();
  await sinEspanol(pagina, 'sign-in, email error');
  await pagina.locator('input[type="email"]').fill('person@example.com');
  await pagina.locator('form button[type="submit"]').click();
  await pagina.locator('input.m2-codigo').waitFor();
  await sinEspanol(pagina, 'sign-in, code step');
  await pagina.locator('form button[type="submit"]').click();
  await pagina.locator('.m2-error').waitFor();
  await sinEspanol(pagina, 'sign-in, code error');
  await pagina.locator('input.m2-codigo').fill('123456');
  await pagina.locator('form button[type="submit"]').click();
  await pagina.locator('.m2-fila-rol').first().waitFor();
  await sinEspanol(pagina, 'sign-in, View as');
});

caso('(a) public verification in English: search, found, not found', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('verificar=buscar'));
  await sinEspanol(pagina, 'verify, empty');
  await pagina.locator('.m2-verificar-buscar input').fill('VM-999');
  await pagina.locator('.m2-verificar-buscar button[type="submit"]').click();
  await pagina.locator('.m2-vacio').waitFor();
  await sinEspanol(pagina, 'verify, not found');
  await abrir(pagina, origen, en('verificar=certificado-001'));
  await pagina.locator('.m2-verificar .m2-linea-firmas').waitFor();
  await sinEspanol(pagina, 'verify, a valid certificate');
});

caso('(a) frame in English: header, View as menu, appearance panel and the restart sheet, in the three roles', [320, 390, 1440], async (pagina, origen, ancho) => {
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    await abrir(pagina, origen, en(`rol=${rol}`));
    const marco = ['.m2-top', ancho > 900 ? '.v-lateral' : '.v-tabs'];
    await sinEspanol(pagina, `${rol}, header and tabs`, marco);
    await pagina.locator('.m2-pildora summary').click();
    await sinEspanol(pagina, `${rol}, View as menu`, ['.m2-top']);
    await pagina.locator('.m2-pildora-menu .m2-pildora-reiniciar').last().click();
    await pagina.locator('dialog[open]').waitFor();
    await sinEspanol(pagina, `${rol}, restart sheet`, ['dialog[open]']);
    await cerrarHoja(pagina);
    await pagina.locator('.m2-preferencias summary').click();
    await sinEspanol(pagina, `${rol}, appearance panel`, ['.m2-top']);
  }
});

caso('(a) the first-visit question in English', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('aside.m2-bienvenida').waitFor();
  await sinEspanol(pagina, 'first-visit question', ['aside.m2-bienvenida']);
});
// The steps say what the logic writes (guia.ts): they turn English with layer (e).
caso('(e) the welcome steps in English', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('aside.m2-bienvenida').waitFor();
  await pagina.locator('aside.m2-bienvenida .m2-bienvenida-acciones button').first().click();
  for (let paso = 0; paso < 3; paso++) {
    await pagina.locator('aside.m2-bienvenida[data-guiando]').waitFor();
    await sinEspanol(pagina, `welcome step ${paso + 1}`, ['aside.m2-bienvenida']);
    await pagina.locator('aside.m2-bienvenida .m2-bienvenida-acciones button').first().click();
  }
});

caso('(a) at 320 the English tab bar uses short labels that fit, and the header does not widen the app', [320], async (pagina, origen) => {
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    await abrir(pagina, origen, en(`rol=${rol}`));
    await yaLaConoce(pagina);
    const etiquetas = await pagina.locator('.m2-tabs a').evaluateAll(ns => ns.map(n => {
      const visible = [...n.querySelectorAll('span')].find(s => s.getClientRects().length && !s.classList.contains('m2-largo'));
      return { texto: visible?.textContent.trim(), corta: visible ? visible.scrollWidth - visible.clientWidth : 0 };
    }));
    assert.ok(etiquetas.every(e => e.corta <= 1), `${rol}: no tab label is cut: ${JSON.stringify(etiquetas)}`);
    const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(desborde <= 0, `${rol}: the page does not scroll sideways (${desborde} px)`);
    const cabecera = await pagina.locator('.m2-top').evaluate(n => n.scrollWidth - n.clientWidth);
    assert.ok(cabecera <= 1, `${rol}: the header fits (${cabecera} px over)`);
  }
  await abrir(pagina, origen, en('rol=operador&seccion=autorizaciones'));
  assert.equal((await pagina.locator('.m2-tabs a[aria-current="page"]').innerText()).trim(), 'Permissions', 'short label in the tab bar');
});

caso('(a) in es-CL the first paint shows no English', [390], async (pagina, origen) => {
  // The first paint is what the server sends: read with scripts off, so hydration cannot fix it afterwards.
  const contexto = await pagina.context().browser().newContext({ javaScriptEnabled: false, locale: 'es-CL' });
  try {
    const cruda = await contexto.newPage();
    await cruda.goto(origen + '/');
    const texto = await cruda.locator('body').innerText();
    assert.match(texto, /Enviar código/, 'the Spanish sign-in is painted');
    assert.doesNotMatch(texto, /Send code|Email|Verify a certificate/, 'no English in the first paint');
    assert.equal(await cruda.title(), 'Vespi Minería');
    await cruda.goto(origen + '/?rol=operador');
    assert.doesNotMatch(await cruda.locator('body').innerText(), /\b(Home|Permissions|Training|Profile)\b/, 'no English tabs in the first paint');
    await cruda.goto(origen + '/?lang=en');
    assert.match(await cruda.locator('body').innerText(), /Send code/, 'with ?lang=en the first paint is English');
  } finally { await contexto.close(); }
}, soloChromium('reads the server HTML with scripts off; the engine does not change what the server sends'));

caso("(a) the language selector's accessible name matches its label in both languages", [320, 390, 1440], async (pagina, origen, ancho) => {
  for (const [lang, etiqueta] of [['es', 'English'], ['en', 'Español']]) {
    for (const query of [`lang=${lang}`, `lang=${lang}&rol=operador`]) {
      await abrir(pagina, origen, query);
      const enCabecera = pagina.locator('.m2-top .v-top-controles > .m2-idioma-texto');
      const conPildora = query.includes('rol=');
      if (ancho < 375 && conPildora) {
        assert.ok(!(await enCabecera.isVisible()), 'under 375 px the header has no room: the selector is not there');
        await pagina.locator('.m2-preferencias summary').click();
        const opcion = pagina.getByRole('radio', { name: etiqueta });
        assert.ok(await opcion.isVisible(), `under 375 px the appearance panel offers «${etiqueta}»`);
        continue;
      }
      assert.ok(await enCabecera.isVisible(), `${query}: the selector is in the header`);
      assert.equal((await enCabecera.innerText()).trim(), etiqueta, `${query}: it names the other language`);
      assert.ok(await pagina.getByRole('button', { name: etiqueta, exact: true }).isVisible(), `${query}: its accessible name is «${etiqueta}»`);
      const alto = (await enCabecera.boundingBox()).height;
      assert.ok(alto >= 44, `${query}: 44 px target (${alto})`);
    }
  }
});

caso('(a) switching language changes the text and keeps the visit', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, 'lang=es&rol=operador');
  await yaLaConoce(pagina);
  // A marker on the window: if the switch reloaded the page, it would be gone.
  await pagina.evaluate(() => { window.__mismaPestana = 'si'; });
  const antes = await pagina.evaluate(() => sessionStorage.getItem('vespi-mineria-v2-1'));
  assert.ok(antes, 'the visit has state');
  const pestana = pagina.locator('a[data-seccion="inicio"]:visible').first();
  const tituloEs = (await pestana.innerText()).trim();
  if (ancho < 375) { await pagina.locator('.m2-preferencias summary').click(); await pagina.getByRole('radio', { name: 'English' }).check(); }
  else await pagina.locator('.m2-top .m2-idioma-texto').click();
  await pagina.waitForFunction(() => document.documentElement.lang === 'en');
  const tituloEn = (await pestana.innerText()).trim();
  assert.equal(tituloEs, 'Inicio');
  assert.equal(tituloEn, 'Home', 'the text changed');
  assert.equal(await pagina.evaluate(() => window.__mismaPestana), 'si', 'same tab, no reload');
  assert.equal(await pagina.evaluate(() => sessionStorage.getItem('vespi-mineria-v2-1')), antes, 'the visit is the same, nothing was re-sent');
  assert.equal(new URL(pagina.url()).searchParams.get('rol'), 'operador', 'the role stays');
});

caso('(a) a language switch made in another tab also sets <html lang> in this one', [1440], async (pagina, origen) => {
  await abrir(pagina, origen, 'lang=es&rol=operador');
  await yaLaConoce(pagina);
  const otra = await pagina.context().newPage();
  try {
    await abrir(otra, origen, '?rol=operador');
    assert.equal(await otra.evaluate(() => document.documentElement.lang), 'es');
    await pagina.locator('.m2-top .m2-idioma-texto').click();
    await pagina.waitForFunction(() => document.documentElement.lang === 'en');
    await otra.locator('a[data-seccion="inicio"]:visible', { hasText: 'Home' }).first().waitFor();
    assert.equal(await otra.evaluate(() => document.documentElement.lang), 'en', 'the other tab reads English and says so to a screen reader');
  } finally { await otra.close(); }
});

caso('(a) with a saved language and no cookie, no other language is ever painted', [390], async (pagina, origen) => {
  // A browser in English whose visit chose Spanish before, and whose cookie is gone (cleared, or a year old).
  await abrir(pagina, origen, 'lang=es');
  await pagina.context().clearCookies();
  // Each painted state of the sign-in button is noted, in this document and in any that replaces it.
  await pagina.addInitScript(() => {
    new MutationObserver(() => {
      if (getComputedStyle(document.documentElement).visibility === 'hidden') return;
      if (/Send code/.test(document.body?.innerText ?? '')) sessionStorage.setItem('__inglesPintado', '1');
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await pagina.goto(origen + '/');
  await pagina.getByRole('button', { name: 'Enviar código' }).waitFor();
  assert.equal(await pagina.evaluate(() => sessionStorage.getItem('__inglesPintado')), null, 'the English sign-in was never painted');
  assert.ok((await pagina.context().cookies()).some(c => c.name === 'vespi-lang' && c.value === 'es'), 'the saved language is in the cookie again');
}, soloChromium('the first paint is decided by the server and an inline script; the engine does not change either'));

// ── (b) (c) (d) Every section of each role, and every sheet it opens, with its form errors ────────────────────────
for (const [rol, secciones] of Object.entries(SECCIONES)) {
  caso(`${CAPA[rol]} ${rol}: every section in English`, [390, 1440], async (pagina, origen) => {
    for (const seccion of secciones) {
      await abrir(pagina, origen, en(`rol=${rol}&seccion=${seccion}`));
      await yaLaConoce(pagina);
      await sinEspanol(pagina, `${rol} · ${seccion}`);
    }
  });
  caso(`${CAPA[rol]} ${rol}: every sheet a section opens, in English, with its form errors`, [390], async (pagina, origen) => {
    const vistas = [];
    for (const seccion of secciones) vistas.push(...await hojasDe(pagina, origen, rol, seccion));
    // The sheets that open from the header menu or from a signal, not from a row of a section.
    for (const [seccion, detalle] of { operador: [['perfil', 'beneficios'], ['inicio', 'guia']], instructor: [['inicio', 'guia'], ['inicio', 'senales']], jefatura: [['inicio', 'guia'], ['inicio', 'senales']] }[rol]) {
      await abrir(pagina, origen, en(`rol=${rol}&seccion=${seccion}&detalle=${detalle}`));
      await yaLaConoce(pagina);
      if (!(await pagina.locator('dialog[open]').count())) continue;
      vistas.push(detalle);
      await sinEspanol(pagina, `${rol} · ${seccion} · sheet ${detalle}`);
    }
    assert.ok(vistas.length > 3, `${rol}: the walk found sheets (${vistas.join(', ')})`);
  });
  caso(`${CAPA[rol]} ${rol}: at 320 no word is cut in English`, [320], async (pagina, origen) => {
    for (const seccion of secciones) {
      await abrir(pagina, origen, en(`rol=${rol}&seccion=${seccion}`));
      await yaLaConoce(pagina);
      const cortadas = await pagina.evaluate(() => [...document.querySelectorAll('.m2-main :is(h1, h2, h3, strong, small, button, a, .v-pill, label, dt, dd)')]
        .filter(n => n.getClientRects().length && !n.closest('[aria-hidden="true"]')).filter(n => {
          const antes = [n.style.overflowWrap, n.style.wordBreak]; n.style.overflowWrap = 'normal'; n.style.wordBreak = 'normal';
          const desborda = n.scrollWidth > n.clientWidth + 1; [n.style.overflowWrap, n.style.wordBreak] = antes; return desborda;
        }).map(n => n.textContent.trim().slice(0, 40)));
      assert.deepEqual(cortadas, [], `${rol} · ${seccion}: no word cut at 320`);
      const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(desborde <= 0, `${rol} · ${seccion}: no sideways scroll (${desborde} px)`);
    }
  });
}

// ── The three signatures, the answers and the quality review, as flows (the sheets the crawl cannot reach) ─────────
caso('(b) operator requests an evaluation and signs, in English', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('rol=operador&seccion=instruccion&detalle=solicitar'));
  await yaLaConoce(pagina);
  const hoja = pagina.locator('dialog[open]');
  await hoja.waitFor();
  await sinEspanol(pagina, 'request, form');
  for (const select of await hoja.locator('select').all()) await select.selectOption({ index: 1 });
  for (const campo of await hoja.locator('input:not([type]), input[type="text"]').all()) if (!(await campo.inputValue())) await campo.fill('Test');
  await hoja.locator('form button[type="submit"]').first().click();
  await dosCuadros(pagina);
  await sinEspanol(pagina, 'request, review before signing');
  const firmar = hoja.locator('button.mobile-action').last();
  if (await firmar.count()) {
    await firmar.click();
    await pagina.waitForTimeout(2600);
    await sinEspanol(pagina, 'request, after signing');
  }
});

caso('(b) a signature in progress is recorded once when the language changes mid-signature', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, 'lang=es&rol=operador&seccion=instruccion&detalle=solicitar');
  const hoja = pagina.locator('dialog[open]');
  await hoja.locator('form button[type="submit"]').click();
  const firmar = hoja.locator('[data-revisar-firma]');
  await firmar.waitFor();
  const hechos = () => pagina.evaluate(() => { const g = JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1') ?? 'null'); return ((g?.estado ?? g)?.hechos ?? []).filter(h => h.tipo === 'pedida' && h.fecha >= '2026-12-07').length; });
  // Only the requests of this visit: the seed history has 44 of its own, dated before the demo date.
  const antes = await hechos();
  await firmar.click();
  // The same store the selector writes; the sheet is modal, so the change comes the way another tab would send it.
  await pagina.evaluate(() => { localStorage.setItem('vespi-lang', 'en'); window.dispatchEvent(new Event('vespi-lang-change')); });
  await pagina.waitForFunction(() => !document.querySelector('[data-revisar-firma]'), null, { timeout: 5000 });
  await pagina.waitForTimeout(600);
  assert.equal(await hechos(), antes + 1, 'the request was signed once');
  assert.equal(new URL(pagina.url()).searchParams.get('detalle')?.split(':')[0], 'certificado', 'the sheet moved on to the request');
  await sinEspanol(pagina, 'the request after a mid-signature switch', ['dialog[open]']);
});

caso('(c) instructor accepts, records the steps and certifies, in English', [390, 1440], async (pagina, origen) => {
  // The request without an answer in the seed data (the «long wait» signal) belongs to another instructor; the
  // instructor's own pupil with steps in progress is alumno-1's group. The walk opens the first pupil with an action.
  await abrir(pagina, origen, en('rol=instructor&seccion=alumnos'));
  await yaLaConoce(pagina);
  const fila = pagina.locator('.m2-main button.m2-fila-boton').first();
  await fila.click();
  const hoja = pagina.locator('dialog[open]');
  await hoja.waitFor();
  await sinEspanol(pagina, 'pupil sheet');
  for (let i = 0; i < 12; i++) {
    const accion = hoja.locator('button.mobile-action:not([disabled])').first();
    if (!(await accion.count())) break;
    await accion.click();
    await pagina.waitForTimeout(400);
    if (!(await pagina.locator('dialog[open]').count())) break;
    await sinEspanol(pagina, `pupil sheet, after action ${i + 1}`);
  }
});

caso('(d) supervisor validates, reviews quality and annuls, in English', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('rol=jefatura&seccion=validar&detalle=validar:certificado-024'));
  await yaLaConoce(pagina);
  const hoja = pagina.locator('dialog[open]');
  await hoja.waitFor();
  await sinEspanol(pagina, 'validate sheet');
  for (let i = 0; i < 4; i++) {
    const accion = hoja.locator('button.mobile-action:not([disabled])').first();
    if (!(await accion.count())) break;
    await accion.click();
    await pagina.waitForTimeout(400);
    if (!(await pagina.locator('dialog[open]').count())) break;
    await sinEspanol(pagina, `validate sheet, after action ${i + 1}`);
  }
  await abrir(pagina, origen, en('rol=jefatura&seccion=validar&detalle=revisar:certificado-002'));
  await pagina.locator('dialog[open]').waitFor();
  await sinEspanol(pagina, 'quality review sheet');
  await erroresDe(pagina, 'quality review sheet');
});

// ── (g) Documents and drawn text ──────────────────────────────────────────────────────────────────────────────────
caso('(g) the two material PDFs have an English twin that reads in English, and the viewer shows it', [1440], async (pagina, origen) => {
  for (const [archivo, titulo] of [['freno-servicio-v1-en.pdf', 'Using the service brake at overspeed'], ['calendario-evaluaciones-v1-en.pdf', 'Evaluation calendar for December']]) {
    const respuesta = await pagina.request.get(origen + '/lab/material/' + archivo);
    assert.equal(respuesta.status(), 200, archivo + ' is served');
    const texto = await textoDePdf(await respuesta.body());
    assert.ok(texto.includes(titulo), `${archivo} carries its English title`);
    assert.deepEqual(espanolDe(texto, archivo), [], `${archivo} reads in English`);
    assert.doesNotMatch(texto, /\bslots?\b/i, `${archivo}: the glossary keeps «Slot» for a crew slot («Cupo»)`);
  }
  await abrir(pagina, origen, en('rol=operador&seccion=instruccion&detalle=documento:freno-servicio'));
  await yaLaConoce(pagina);
  assert.match(await pagina.locator('dialog[open] iframe.m2-visor-pdf').getAttribute('src'), /freno-servicio-v1-en\.pdf$/, 'the viewer shows the English PDF');
}, soloChromium('reads files the server sends and an iframe address; the engine does not change them'));

caso('(g) the certificate PDF downloads in English', [1440], async (pagina, origen) => {
  await abrir(pagina, origen, en('rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001'));
  await yaLaConoce(pagina);
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('dialog[open] .m2-certificado-acciones button').first().click()]);
  assert.match(descarga.suggestedFilename(), /^certificate-VM-\d+\.pdf$/);
  const ruta = await descarga.path();
  const { readFile } = await import('node:fs/promises');
  const texto = await textoDePdf(await readFile(ruta));
  assert.ok(texto.includes('Training certificate'), 'the PDF has its English heading');
  assert.deepEqual(espanolDe(texto, 'certificate PDF'), [], 'the certificate PDF reads in English');
}, soloChromium('the PDF is built by the same code in every engine; the download is read in Chromium'));

caso('(g) what the canvas draws, the certificate image and the downloadable card, is English', [390], async (pagina, origen) => {
  await pagina.addInitScript(() => {
    window.__dibujado = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (texto, ...resto) { window.__dibujado.push(String(texto)); return original.call(this, texto, ...resto); };
  });
  await abrir(pagina, origen, en('rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001'));
  await yaLaConoce(pagina);
  await pagina.locator('dialog[open] img.m2-certificado-imagen').waitFor();
  const delCertificado = await pagina.evaluate(() => window.__dibujado.join(' | '));
  await abrir(pagina, origen, en('rol=operador&seccion=perfil'));
  await yaLaConoce(pagina);
  await pagina.locator('.m2-tarjeta-persona-acciones .m2-secundario').click();
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.locator('dialog[open] button.mobile-action').click()]);
  assert.match(descarga.suggestedFilename(), /\.png$/);
  const dibujado = delCertificado + ' | ' + await pagina.evaluate(() => window.__dibujado.join(' | '));
  assert.ok(dibujado.includes('Vespi Mining'), 'the drawn brand is English: ' + dibujado);
  assert.deepEqual(espanolDe(dibujado, 'canvas'), [], 'drawn text: ' + dibujado);
}, soloChromium('patches the canvas of the page to read what it draws'));

const app = next({ dev: false });
const servidor = createServer(app.getRequestHandler());
let browser;
let fallas = 0;
try {
  await app.prepare();
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const origen = 'http://127.0.0.1:' + servidor.address().port;
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({ executablePath: process.env.VESPI_CHROMIUM || (existsSync(chrome) ? chrome : undefined), args: ['--no-sandbox'] });
  for (const { nombre, anchos, fn } of casos) {
    if (!elegido(nombre)) continue;
    for (const ancho of anchos) {
      const contexto = await browser.newContext({
        viewport: { width: ancho, height: ancho > 900 ? ALTO[ancho] ?? 900 : 844 }, isMobile: ancho <= 900, hasTouch: ancho <= 900,
        colorScheme: 'light', locale: 'en-US', acceptDownloads: true,
      });
      await conCadenaSimulada(contexto);
      const pagina = await contexto.newPage();
      try {
        await fn(pagina, origen, ancho);
        console.log('ok   ' + ancho + ' · ' + nombre);
      } catch (error) {
        fallas++;
        console.log('FALLA ' + ancho + ' · ' + nombre + '\n      ' + String(error.message).split('\n').slice(0, 14).join('\n      '));
      } finally { await contexto.close(); }
    }
  }
  const pares = sinPares ? [] : casos.filter(c => c.anchos.some(a => a <= 900) && elegido(c.nombre));
  for (const c of pares.filter(c => !c.webkit)) console.log('no WebKit pair · ' + c.nombre + ' — ' + c.motivo);
  const safari = pares.filter(c => c.webkit);
  if (safari.length) {
    let motor;
    try { motor = await webkit.launch(); } catch (error) { fallas += safari.length; console.log('FALLA safari · WebKit is not installed: ' + String(error.message).split('\n')[0]); }
    if (motor) {
      for (const { nombre, fn } of safari) {
        const contexto = await motor.newContext({ ...devices['iPhone 13 Mini'], colorScheme: 'light', locale: 'en-US', acceptDownloads: true });
        await conCadenaSimulada(contexto);
      const pagina = await contexto.newPage();
        try { await fn(pagina, origen, 375); console.log('ok   safari · ' + nombre); }
        catch (error) { fallas++; console.log('FALLA safari · ' + nombre + '\n      ' + String(error.message).split('\n').slice(0, 14).join('\n      ')); }
        finally { await contexto.close(); }
      }
      await motor.close();
    }
  }
  if (fallas) throw new Error(fallas + ' cases failed');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  servidor.closeAllConnections();
  if (servidor.listening) await new Promise(resolve => servidor.close(resolve));
  await app.close();
}
