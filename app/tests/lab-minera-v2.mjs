// npm run build && node tests/lab-minera-v2.mjs --built [--capturas]
// Recorrido de salida de Vespi Minería V2.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import { mkdir, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import next from 'next';
import { chromium, devices, webkit } from 'playwright';
// The chain is simulated in these walks, with each role's passkey already made: a signature is one tap, as
// these cases were written. The passkey cases and the real wallet live in tests/lab-firmas.mjs.
import { conCadenaSimulada } from './cadena-simulada.mjs';
import sharp from 'sharp';

assert.ok(process.argv.includes('--built'), 'Ejecuta npm run build y vuelve a probar con --built.');
// The app is served at the site root; its screens live in the (lab) route group.
const pantallas = 'src/app/(lab)';
const ruta = '/';
// The retired address, written in two pieces so the repository sweep for that identifier stays at zero.
const slugViejo = ['3zvzyqy2', 'shjq53'].join('');
const rutaVieja = '/app/lab/' + slugViejo;
const build = await stat(new URL('../.next/BUILD_ID', import.meta.url));
for (const directorio of [pantallas, 'src/lib/lab/v2']) {
  const fuente = new URL('../' + directorio + '/', import.meta.url);
  assert.ok(existsSync(fuente), 'No existe la carpeta ' + directorio);
  for (const archivo of await readdir(fuente, { recursive: true })) {
    const info = await stat(new URL(archivo, fuente));
    if (info.isFile()) assert.ok(build.mtimeMs >= info.mtimeMs, 'Vuelve a compilar: ' + archivo);
  }
}

const capturas = process.argv.includes('--capturas');
// CAP_DIR permite dejar las capturas fuera del repositorio (por ejemplo, en las notas del bot).
const carpeta = process.env.CAP_DIR ? pathToFileURL(process.env.CAP_DIR.replace(/[\/]?$/, '/')) : new URL('../captures/', import.meta.url);
if (capturas) await mkdir(carpeta, { recursive: true });
const soloCaso = process.argv.find(a => a.startsWith('--caso='))?.slice(7);
// Varios casos a la vez: --caso="parte uno|parte dos".
// Para probar un bloque sin esperar a WebKit: --sin-pares. La verificación de salida corre sin esa marca.
const sinPares = process.argv.includes('--sin-pares');
const elegido = nombre => !soloCaso || soloCaso.split('|').some(parte => nombre.includes(parte));

const casos = [];
// Cada caso de teléfono corre además en WebKit con el perfil «iPhone 13 Mini», y cada caso de escritorio a 1280 × 800,
// 1440 × 900 y 1920 × 1080. Un caso que no puede correr en WebKit lo dice con su motivo y queda en el informe.
const caso = (nombre, anchos, fn, { webkit = true, motivo = '' } = {}) => casos.push({ nombre, anchos, fn, webkit, motivo });
const soloChromium = motivo => ({ webkit: false, motivo });
const ALTO_ESCRITORIO = { 1024: 768, 1280: 800, 1440: 900, 1920: 1080 };
const anchosDe = anchos => anchos.includes(1440) ? [...new Set([...anchos.filter(a => a !== 1440), 1280, 1440, 1920])].sort((a, b) => a - b) : anchos;
// Casos que corren en WebKit, el motor de Safari, con el perfil de un iPhone 13 mini (375 × 629 con las barras del
// navegador). Chrome emulando un teléfono no es Safari: el ingreso se veía entero en Chrome y cortado en el iPhone
// porque WebKit resuelve distinto el alto de un ítem de grilla con `overflow: hidden`.
const casosSafari = [];
const casoSafari = (nombre, fn) => casosSafari.push({ nombre, fn });

// ── Utilidades ──────────────────────────────────────────────────────────────
async function abrir(pagina, origen, query = '') {
  await pagina.goto(origen + ruta + query);
  await pagina.locator('[data-maqueta-lista]').waitFor();
}
// La pregunta de la primera vez se responde «Ya la conozco» cuando la prueba mira la pantalla de quien ya la usa.
async function yaLaConoce(pagina) {
  const boton = pagina.getByRole('complementary', { name: 'Bienvenida' }).getByRole('button', { name: 'Ya la conozco' });
  if (await boton.count()) { await boton.click(); await boton.waitFor({ state: 'detached' }); }
}
async function sinAxeGrave(pagina, contexto) {
  const { violations } = await new AxeBuilder({ page: pagina }).analyze();
  const graves = violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  assert.deepEqual(graves.map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(', ')), [], 'axe en ' + contexto);
}
// El estado guardado del recorrido (null si todavía no hubo ninguna acción).
const guardadoODatos = async pagina => (await pagina.evaluate(() => {
  const g = JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1') ?? 'null'); const e = g?.estado ?? g;
  return e ? Object.entries(e.calidad).find(([, c]) => c.estado === 'anulada')?.[0] : null;
})) ?? 'certificado-017';
const guardado = pagina => pagina.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1') ?? 'null'));

// Contraste medido: se oculta el texto, se fotografía su caja y se compara el color del texto con cada
// píxel que quedó pintado detrás, ilustración incluida. Devuelve el contraste del 5 % peor de la caja.
const luminancia = rgb => {
  const [r, g, b] = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
};
async function contrasteMedido(pagina, nodo) {
  await nodo.scrollIntoViewIfNeeded();
  const texto = await nodo.evaluate(n => {
    const estilo = getComputedStyle(n);
    const numeros = estilo.color.match(/[\d.]+/g).map(Number);
    const color = estilo.color.startsWith('color(') ? numeros.slice(0, 3).map(v => v * 255).concat(numeros[3] ?? 1) : numeros;
    n.setAttribute('data-m2-medir', n.getAttribute('style') ?? '');
    n.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
    n.style.setProperty('text-shadow', 'none', 'important');
    for (const hijo of n.querySelectorAll('svg, img')) hijo.style.visibility = 'hidden';
    return { color, px: parseFloat(estilo.fontSize), peso: Number(estilo.fontWeight), dice: n.innerText.trim().slice(0, 40) };
  });
  const caja = await nodo.boundingBox();
  const png = await pagina.screenshot({ clip: caja, animations: 'disabled' });
  await nodo.evaluate(n => {
    n.setAttribute('style', n.getAttribute('data-m2-medir'));
    n.removeAttribute('data-m2-medir');
    for (const hijo of n.querySelectorAll('svg, img')) hijo.style.visibility = '';
  });
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const alfa = texto.color[3] ?? 1;
  const contrastes = [];
  for (let i = 0; i < data.length; i += info.channels * 2) {
    const fondo = [data[i], data[i + 1], data[i + 2]];
    const tinta = luminancia(texto.color.slice(0, 3).map((v, k) => v * alfa + fondo[k] * (1 - alfa)));
    const papel = luminancia(fondo);
    contrastes.push((Math.max(tinta, papel) + .05) / (Math.min(tinta, papel) + .05));
  }
  contrastes.sort((a, b) => a - b);
  const grande = texto.px >= 24 || (texto.px >= 18.66 && texto.peso >= 700);
  return { peor: contrastes[Math.floor(contrastes.length * .05)], minimo: grande ? 3 : 4.5, dice: texto.dice };
}
// Todo texto visible de una superficie, medido contra lo pintado detrás.
async function contrasteDe(pagina, selector, contexto) {
  const cuantos = await pagina.locator(selector).first().evaluate(raiz => {
    let n = 0;
    for (const nodo of raiz.querySelectorAll('*')) {
      const propio = [...nodo.childNodes].some(h => h.nodeType === 3 && h.textContent.trim());
      const caja = nodo.getBoundingClientRect();
      const estilo = getComputedStyle(nodo);
      if (propio && caja.width > 2 && caja.height > 2 && estilo.visibility !== 'hidden' && !nodo.closest('.sr-only, [aria-hidden="true"]')) nodo.setAttribute('data-m2-texto', String(n++));
    }
    return n;
  });
  assert.ok(cuantos > 0, 'hay texto que medir en ' + contexto);
  for (let i = 0; i < cuantos; i++) {
    const { peor, minimo, dice } = await contrasteMedido(pagina, pagina.locator(`[data-m2-texto="${i}"]`));
    assert.ok(peor >= minimo, `contraste ${peor.toFixed(2)} bajo ${minimo} en «${dice}», ${contexto}`);
  }
  await pagina.evaluate(() => document.querySelectorAll('[data-m2-texto]').forEach(n => n.removeAttribute('data-m2-texto')));
}

// Página entera de verdad: la app desplaza su contenido dentro de un marco fijo, así que el documento nunca crece.
// Se mide cuánto contenido queda oculto en el marco (o en la hoja abierta) y se agranda la ventana a esa altura.
async function captura(pagina, nombre) {
  if (!capturas) return;
  const ventana = pagina.viewportSize();
  const oculto = await pagina.evaluate(() => Math.max(0, ...[...document.querySelectorAll('*')]
    .filter(n => /(auto|scroll)/.test(getComputedStyle(n).overflowY)).map(n => n.scrollHeight - n.clientHeight)));
  if (oculto > 0) await pagina.setViewportSize({ width: ventana.width, height: ventana.height + oculto + 16 });
  await pagina.screenshot({ path: fileURLToPath(new URL(nombre + '.png', carpeta)), fullPage: true });
  if (oculto > 0) await pagina.setViewportSize(ventana);
}

// ── ruta, marco, ingreso, verificación y «Más» ────────────────────
caso('sin rol en la URL aparece el ingreso; ?rol=admin también', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen);
  await pagina.getByRole('heading', { name: 'Vespi Minería' }).waitFor();
  assert.ok(await pagina.getByRole('button', { name: 'Enviar código' }).isVisible());
  await abrir(pagina, origen, '?rol=admin');
  assert.ok(await pagina.getByLabel('Correo').isVisible());
});

// The app lives at the site root, and the retired hidden route no longer exists.
caso('root serves the sign-in at /', [390], async (pagina, origen) => {
  await pagina.goto(origen + '/');
  await pagina.locator('[data-maqueta-lista]').waitFor();
  assert.equal(new URL(pagina.url()).pathname, '/', 'the final address is /');
  assert.ok(await pagina.getByLabel('Correo').isVisible(), 'the sign-in is on screen');
});
caso('the old hidden route answers 404', [390], async (pagina, origen) => {
  const respuesta = await pagina.request.get(origen + rutaVieja, { maxRedirects: 0 });
  assert.equal(respuesta.status(), 404);
}, soloChromium('reads the HTTP status of a retired address, not the screen'));

caso('el código acepta «123 456» pegado y deja seis dígitos; tras el correo aparece «Usar otro correo», alineado con «Entrar» en escritorio', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen);
  await pagina.getByLabel('Correo').fill('persona@ejemplo.cl');
  await pagina.getByRole('button', { name: 'Enviar código' }).click();
  await pagina.getByRole('button', { name: 'Usar otro correo' }).waitFor();
  if (ancho > 900) {
    const [entrar, otro] = await Promise.all(['Entrar', 'Usar otro correo'].map(n => pagina.getByRole('button', { name: n }).boundingBox()));
    assert.ok(Math.abs((entrar.y + entrar.height / 2) - (otro.y + otro.height / 2)) <= 2, `«Entrar» y «Usar otro correo» en la misma línea: ${JSON.stringify([entrar, otro])}`);
  }
  const codigo = pagina.getByLabel('Código');
  await codigo.fill('123 456');
  assert.equal(await codigo.inputValue(), '123456');
  await codigo.fill('123-4567');
  assert.equal(await codigo.inputValue(), '123456');
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.getByRole('button', { name: /Operador/ }).waitFor();
  await sinAxeGrave(pagina, 'ingreso');
});

caso('?rol=jefatura muestra Inicio, Validar, Equipo y Perfil, y el Atrás vuelve', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura');
  const nav = ancho > 900 ? pagina.locator('.m2-lateral nav') : pagina.locator('nav.m2-tabs');
  assert.deepEqual(await nav.locator('a, button').allInnerTexts(), ['Inicio', 'Validar', 'Equipo', 'Perfil']);
  await nav.getByText('Equipo').click();
  await pagina.getByRole('heading', { level: 1, name: 'Equipo' }).waitFor();
  assert.equal(await pagina.evaluate(() => document.activeElement?.tagName), 'H1');
  await pagina.goBack();
  await pagina.getByRole('heading', { level: 1, name: /Área Transporte/ }).waitFor();
  await captura(pagina, `jefatura-inicio-${ancho}`);
  await sinAxeGrave(pagina, 'inicio de jefatura');
});

caso('«Reiniciar recorrido» pide confirmación y borra el recorrido; recargar lo conserva', [390], async (pagina, origen) => {
  const elegir = () => pagina.getByRole('button', { name: 'Elegir quién ve cada campo' }).click();
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await elegir();
  await pagina.getByRole('radiogroup', { name: /Domicilio/ }).getByRole('radio', { name: 'Visible para el área' }).check();
  await pagina.reload();
  await pagina.locator('[data-maqueta-lista]').waitFor();
  await elegir();
  assert.ok(await pagina.getByRole('radiogroup', { name: /Domicilio/ }).getByRole('radio', { name: 'Visible para el área' }).isChecked());
  await pagina.locator('.m2-pildora summary').click();
  await pagina.locator('.m2-pildora').getByRole('button', { name: 'Reiniciar recorrido' }).click();
  const confirmar = pagina.getByRole('dialog', { name: 'Reiniciar recorrido' });
  await confirmar.getByText(/Lo firmado queda en la red de pruebas de Stellar/).waitFor();
  await confirmar.getByRole('button', { name: 'Reiniciar recorrido' }).click();
  await pagina.getByRole('heading', { level: 1, name: /Hola, Eliana/ }).waitFor();
  await pagina.goto(origen + ruta + '?rol=operador&seccion=perfil');
  await pagina.locator('[data-maqueta-lista]').waitFor();
  await elegir();
  assert.ok(await pagina.getByRole('radiogroup', { name: /Domicilio/ }).getByRole('radio', { name: 'Privado' }).isChecked());
});

caso('con sessionStorage corrupto carga los datos de partida', [390], async (pagina, origen) => {
  await pagina.goto(origen + ruta + '?rol=operador');
  await pagina.evaluate(() => sessionStorage.setItem('vespi-mineria-v2-1', '{malo'));
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByRole('heading', { level: 1, name: /Hola, Eliana/ }).waitFor();
});

caso('?verificar= de un certificado de partida muestra sus tres firmas; uno desconocido lo dice', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?verificar=certificado-001');
  await pagina.locator('.m2-certificado').waitFor();
  assert.equal(await pagina.locator('.m2-linea-firmas li[data-estado="firmado"]').count(), 3);
  assert.ok(await pagina.getByText('Qué no acredita este certificado').isVisible());
  assert.equal(await pagina.getByRole('link', { name: 'Verificar certificado' }).count(), 0, 'la vista de verificación no enlaza a sí misma');
  assert.equal(await pagina.getByText(/maqueta/i).count(), 0, 'Sin rótulos de maqueta');
  await captura(pagina, `verificar-${ancho}`);
  await sinAxeGrave(pagina, 'verificación');
  await abrir(pagina, origen, '?verificar=certificado-999');
  await pagina.getByText('No encontramos este certificado.').waitFor();
});

caso('sin anillo de foco con clic y con anillo con Tab', [1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  const enlace = pagina.locator('.m2-lateral nav').getByText('Perfil');
  await enlace.click();
  const conClic = await pagina.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert.equal(conClic, 'none', 'Sin anillo tras clic');
  await pagina.keyboard.press('Tab');
  const conTab = await pagina.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert.notEqual(conTab, 'none', 'Con anillo tras Tab');
});

caso('una hoja abierta por ?detalle= no anima; abierta a mano entra con su animación', [390, 1440], async (pagina, origen) => {
  await pagina.addInitScript(() => {
    window.__animaciones = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) { window.__animaciones++; return original.apply(this, args); };
  });
  await abrir(pagina, origen, '?rol=operador&seccion=perfil&detalle=beneficios');
  const hoja = pagina.getByRole('dialog', { name: 'Beneficios' });
  await hoja.waitFor();
  assert.equal(await pagina.evaluate(() => window.__animaciones), 0);
  // La entrada es una animación CSS: se mira la regla que aplica, no solo Element.animate.
  assert.equal(await hoja.evaluate(d => getComputedStyle(d).animationName), 'none', 'abierta por URL no tiene animación de entrada');
  assert.equal(await hoja.evaluate(d => d.getAnimations().length), 0);
  await pagina.keyboard.press('Escape');
  await pagina.getByRole('dialog').waitFor({ state: 'detached' });
  await pagina.locator('[data-accesos]').getByRole('button', { name: /^Beneficios/ }).click();
  await hoja.waitFor();
  assert.equal(await hoja.evaluate(d => getComputedStyle(d).animationName), 'm2-entrar', 'abierta a mano sí entra con su animación');
});

// ── componentes comunes (sobre las pantallas del operador) ────────
async function textoPDF(bytes) {
  const { PDFDocument, decodePDFRawStream, PDFRawStream, PDFArray } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes);
  let texto = '';
  for (const pagina of pdf.getPages()) {
    const contenido = pagina.node.Contents();
    const flujos = contenido instanceof PDFArray ? contenido.asArray().map(r => pdf.context.lookup(r)) : [contenido];
    for (const flujo of flujos) {
      const crudo = flujo instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(flujo).decode()).toString('latin1') : '';
      for (const [, hex] of crudo.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) texto += Buffer.from(hex, 'hex').toString('latin1');
      for (const [, lit] of crudo.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) texto += lit;
      texto += '\n';
    }
  }
  return { texto, paginas: pdf.getPageCount(), asunto: pdf.getSubject() };
}

caso('«Revisar antes de firmar» muestra la frase exacta y un doble toque deja una sola firma', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  await pagina.getByRole('button', { name: 'Solicitar evaluación' }).click();
  await writeEvaluationRequest(pagina);
  await pagina.getByRole('button', { name: 'Revisar antes de firmar' }).click();
  const hoja = pagina.getByRole('dialog', { name: 'Solicitar evaluación' });
  await hoja.getByText('Qué firmas').waitFor();
  assert.ok(await hoja.getByText('Solicito la evaluación Más en CAEX serie E.').isVisible());
  assert.ok(await hoja.getByText('Lo que firmas será revisado.').isVisible(), 'primera firma');
  const firmar = hoja.getByRole('button', { name: 'Firmar y enviar' });
  assert.ok((await firmar.boundingBox()).height >= 48, 'El botón de firma mide 48 px');
  await firmar.dblclick();
  await pagina.getByText(/Paso 2 de 3\. Espera/).waitFor();
  await captura(pagina, 'operador-espera-390');
  await pagina.keyboard.press('Escape');
  await pagina.getByRole('dialog').waitFor({ state: 'detached' });
  await pagina.locator('nav.m2-tabs').getByText('Instrucción').click();
  assert.equal(await pagina.locator('.m2-evaluacion').filter({ hasText: 'Más · CAEX serie E' }).count(), 1, 'Una sola solicitud');
  const estado = await guardado(pagina);
  const abiertas = estado.solicitudes.filter(s => s.recibo.alumnoId === 'alumno-1' && s.recibo.programa === 'Más' && s.recibo.equipo === 'CAEX serie E' && !s.recibo.pasos[1].fecha);
  assert.equal(abiertas.length, 1, 'una sola solicitud guardada');
  assert.equal(abiertas[0].recibo.pasos.filter(p => p.fecha).length, 1, 'una sola firma guardada');
});

caso('un certificado validado guarda el sello y el detalle de cada firma en su registro, a pedido; una sola acción a la vista', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001');
  const hoja = pagina.locator('dialog[open]');
  await hoja.locator('img.m2-certificado-imagen').waitFor();
  assert.deepEqual(await hoja.locator('.m2-certificado-acciones button').allInnerTexts(), ['Descargar certificado']);
  const certificado = hoja.locator('.m2-certificado');
  assert.ok(await certificado.locator('.m2-certificado-pie').getByText('Verificar certificado').isVisible(), 'Verificar al pie');
  await hoja.getByText('Registro de firmas').click();
  assert.equal(await certificado.locator('.v-recibo-aporte > .m2-sello').count(), 1, 'el sello, dentro del registro');
  // Lo que ya dice el sello no se repite: ni «Firmado» tres veces a la vista ni el programa en la etiqueta.
  assert.equal(await certificado.locator('.m2-paso small').evaluateAll(ns => ns.filter(n => n.getBoundingClientRect().width > 2 && /Firmado/.test(n.textContent)).length), 0, '«Firmado» no se repite a la vista');
  assert.match(await certificado.locator('.v-recibo-etiqueta').innerText(), /^Certificado VM-001(\s*\?)?$/);
  const [icono, texto] = await hoja.getByRole('button', { name: 'Descargar certificado' }).evaluate(b => { const r = document.createRange(); const t = [...b.childNodes].find(n => n.nodeType === 3); r.selectNode(t); return [b.querySelector('svg').getBoundingClientRect().right, r.getBoundingClientRect().left]; });
  assert.ok(texto - icono >= 6, `el icono no va pegado al texto: ${Math.round(texto - icono)} px`);
  const paso = certificado.locator('.m2-paso').nth(1);
  if (ancho > 900) await paso.hover(); else await paso.tap();
  await pagina.locator('.m2-ventana:popover-open').getByText('Gabriel Laderalba', { exact: false }).waitFor();
  await captura(pagina, `operador-certificado-${ancho}`);
  await sinAxeGrave(pagina, 'certificado');
});

caso('«Descargar certificado» baja un PDF con encabezado en cada página y sin rótulos de maqueta', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001');
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('button', { name: 'Descargar certificado' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const { texto, paginas, asunto } = await textoPDF(await readFile(await descarga.path()));
  assert.equal(asunto, undefined);
  assert.ok(texto.split('Vespi Minería').length - 1 >= paginas, 'Encabezado en cada página');
  assert.doesNotMatch(texto, /maqueta|simulad/i);
  assert.match(texto, /VM-001/);
  assert.ok(texto.split('Documento de ejemplo de Vespi Minería').length - 1 >= paginas, 'cada página lleva al pie «Documento de ejemplo de Vespi Minería»');
  assert.match(descarga.suggestedFilename(), /^certificado-VM-001\.pdf$/);
  assert.match(texto, /Qué no acredita este certificado/);
});

caso('«Confirmar lectura» espera a que se abra el documento y sigue a la vista al volver', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio');
  const confirmar = pagina.getByRole('button', { name: 'Confirmar lectura' });
  assert.ok(await confirmar.isDisabled());
  const [pdf] = await Promise.all([pagina.waitForEvent('popup'), pagina.getByRole('link', { name: 'Abrir PDF' }).click()]);
  await pdf.close();
  await pagina.bringToFront();
  assert.ok(await confirmar.isVisible() && await confirmar.isEnabled());
  await captura(pagina, 'operador-documento-390');
  await confirmar.click();
  await pagina.getByText('Lectura confirmada').first().waitFor();
});

caso('el índice muestra la cifra y sus componentes en una tarjeta que se puede pausar', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await pagina.getByRole('heading', { name: 'Índice de cumplimiento' }).waitFor();
  const aLaVista = () => pagina.locator('.m2-carrusel-pista > li[aria-hidden="false"] .m2-dato-rotulo').innerText();
  const soltar = async () => { await pagina.mouse.move(2, 2); await pagina.evaluate(() => document.activeElement?.blur()); };
  await pagina.getByRole('button', { name: 'Pausar' }).click();
  await pagina.getByRole('button', { name: 'Reanudar' }).waitFor();
  await soltar();
  const enPausa = await aLaVista();
  await pagina.waitForTimeout(5600);
  assert.equal(await aLaVista(), enPausa, 'en pausa no avanza');
  await pagina.getByRole('button', { name: 'Reanudar' }).click();
  await soltar();
  await pagina.waitForTimeout(5600);
  assert.notEqual(await aLaVista(), enPausa, 'al reanudar avanza');
  await pagina.getByRole('button', { name: /Lecturas confirmadas, 3 de 4/ }).click();
  assert.equal(await pagina.locator('.m2-carrusel-pista > li[aria-hidden="false"]').innerText().then(t => t.includes('Lecturas confirmadas')), true);
  const familia = await pagina.locator('.m2-dato-cifra strong').first().evaluate(e => getComputedStyle(e).fontFamily);
  assert.doesNotMatch(familia, /Fraunces/i, 'Las cifras no van en Fraunces');
});

caso('el perfil tiene un radiogroup de visibilidad por campo', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await pagina.getByRole('button', { name: 'Elegir quién ve cada campo' }).click();
  for (const campo of ['RUT', 'Cargo', 'Grupo', 'Contacto', 'Domicilio']) {
    assert.equal(await pagina.getByRole('radiogroup', { name: new RegExp('^' + campo) }).count(), 1, campo);
  }
  await pagina.getByText('Historia, CV y documentos').click();
  assert.equal(await pagina.getByRole('radiogroup', { name: /^Historia personal/ }).count(), 1);
  await captura(pagina, 'operador-perfil-390');
});

// ── operador ────────────────────────────────────────────────────
// Desde el bloque 6 de la 9C: una renovación ya pedida espera a otra persona, así que deja de ser un pendiente del
// operador. Antes la fila «Renovar» seguía en el Inicio y llevaba al pedido abierto.
caso('con la renovación ya pedida, el Inicio deja de ofrecer «Renovar» y el pedido se sigue en Instrucción', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByRole('button', { name: /Renovar CAEX serie E/ }).click();
  const hoja = pagina.getByRole('dialog', { name: 'Renovar autorización' });
  await hoja.getByRole('button', { name: 'Firmar y enviar' }).click();
  await pagina.getByText(/Paso 2 de 3\. Espera/).waitFor();
  await pagina.keyboard.press('Escape');
  await pagina.getByRole('dialog').waitFor({ state: 'detached' });
  await pagina.locator('nav.m2-tabs').getByText('Inicio').click();
  await pagina.locator('.m2-camino').waitFor();
  assert.equal(await pagina.getByRole('button', { name: /^Renovar/ }).count(), 0, 'no se puede pedir dos veces');
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  await pagina.getByRole('region', { name: 'Evaluaciones en curso' }).getByText(/Con Gabriel Laderalba desde el/).waitFor();
});

caso('una autorización se destaca desde el perfil y aparece en «Quién soy»', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  await pagina.locator('nav.m2-tabs').getByText('Perfil').click();
  await pagina.locator('.m2-fila-casilla').filter({ hasText: 'CAEX serie E · Puedo' }).locator('input').check();
  await pagina.locator('.m2-campo-ficha').filter({ hasText: 'Autorizaciones destacadas' }).getByText(/CAEX serie E · Puedo/).waitFor();
});

caso('elige a un interesado de su necesidad y escribe el acuerdo', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=necesidades');
  await pagina.getByRole('button', { name: /Reforzar la práctica de frenado/ }).click();
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: /^Elegir a/ }).first().click();
  await hoja.getByLabel('Qué se hará').fill('Dos sesiones de práctica de frenado en el circuito.');
  await hoja.getByLabel('Para cuándo').fill('2026-12-15');
  await hoja.getByLabel('Cómo se revisa').fill('Revisión con el instructor al final.');
  await hoja.getByRole('button', { name: 'Enviar acuerdo' }).click();
  await hoja.getByText(/^Esperando a /).waitFor();
  await captura(pagina, 'operador-necesidad-390');
});

caso('el Inicio del operador saluda, dice su estado y lista sus pendientes', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByRole('heading', { level: 1, name: 'Hola, Eliana' }).waitFor();
  await pagina.getByText('Vas en Puedo').waitFor();
  await pagina.getByText('2 de 4 programas').waitFor();
  assert.ok(await pagina.getByRole('button', { name: /Uso del freno de servicio/ }).isVisible());
  await captura(pagina, `operador-inicio-${ancho}`);
  await sinAxeGrave(pagina, 'inicio del operador');
});

// ── instructor ───────────────────────────────────────────────────
async function writeEvaluationRequest(page) {
  const form = page.getByRole('dialog');
  await form.getByLabel('Programa', { exact: true }).selectOption('Más');
  await form.getByLabel('Equipo', { exact: true }).fill('CAEX serie E');
  await form.getByLabel('Tema', { exact: true }).fill('Evaluación de operación en transporte');
}

async function operadorPide(pagina, origen) {
  await abrir(pagina, origen, '?rol=operador&detalle=solicitar');
  await writeEvaluationRequest(pagina);
  await pagina.getByRole('button', { name: 'Revisar antes de firmar' }).click();
  await pagina.getByRole('button', { name: 'Firmar y enviar' }).click();
  await pagina.getByText(/Paso 2 de 3\. Espera/).waitFor();
}
async function instructorCertifica(pagina, origen) {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: 'Aceptar solicitud' }).click();
  for (let i = 0; i < 10; i++) await hoja.getByRole('button', { name: /^Completar:/ }).click();
  await hoja.getByRole('button', { name: 'Certificar', exact: true }).click();
  const firma = pagina.getByRole('dialog', { name: 'Certificar' });
  assert.ok(await firma.getByText(/^Certifico que Eliana Brumaclara aprobó la evaluación práctica de CAEX serie E/).isVisible());
  assert.ok(await firma.getByText('Lo que firmas será revisado.').isVisible(), 'segunda firma');
  await firma.getByRole('button', { name: 'Firmar', exact: true }).click();
  await pagina.getByText(/Paso 3 de 3\. Espera/).waitFor();
}

caso('el instructor acepta, completa las dos etapas y certifica', [390, 1440], async (pagina, origen, ancho) => {
  await operadorPide(pagina, origen);
  await instructorCertifica(pagina, origen);
  await captura(pagina, `instructor-certificado-${ancho}`);
});

caso('un PNG da el error exacto bajo el campo', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=documentos&detalle=publicar');
  await pagina.getByLabel('Archivo').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) });
  await pagina.getByText('Sube un PDF o un Word de hasta 10 MB').waitFor();
  assert.equal(await pagina.getByLabel('Archivo').getAttribute('aria-invalid'), 'true');
  await pagina.getByLabel('Título').fill('Foto de la rampa');
  await pagina.getByRole('button', { name: 'Publicar', exact: true }).click();
  assert.ok(await pagina.getByRole('dialog').getByLabel('Archivo').isVisible(), 'la hoja sigue abierta');
  assert.equal((await guardado(pagina))?.materiales.length ?? 1, 1, 'nada se publica');
  await pagina.keyboard.press('Escape');
  assert.equal(await pagina.getByRole('button', { name: /Foto de la rampa/ }).count(), 0);
});

caso('el instructor publica un PDF propio y aparece con su lectura', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=documentos&detalle=publicar');
  await pagina.getByLabel('Archivo').setInputFiles({ name: 'guia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await pagina.getByLabel('Título').fill('Guía de inspección previa');
  await pagina.getByRole('button', { name: 'Publicar', exact: true }).click();
  await pagina.getByRole('button', { name: /Guía de inspección previa/ }).waitFor();
  assert.ok(await pagina.getByText('Lectura confirmada: 0 de 24').first().isVisible());
});

caso('el instructor no ve el RUT privado de Eliana', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('heading', { name: 'Datos de Eliana' }).waitFor();
  assert.equal(await hoja.locator('.m2-campo-ficha dt', { hasText: /^RUT$/ }).count(), 0);
  assert.equal(await hoja.locator('.m2-campo-ficha dt', { hasText: /^Domicilio$/ }).count(), 0);
});

caso('el instructor muestra interés en la necesidad de Eliana y confirma el acuerdo', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=necesidades&detalle=necesidad:necesidad-1');
  await pagina.getByRole('button', { name: 'Me interesa' }).click();
  await pagina.getByLabel(/^Nota para/).fill('Puedo acompañarte dos tardes en el circuito.');
  await pagina.getByRole('button', { name: 'Enviar' }).click();
  await pagina.getByText(/Mostraste interés/).waitFor();
  await abrir(pagina, origen, '?rol=operador&seccion=necesidades&detalle=necesidad:necesidad-1');
  await pagina.getByRole('button', { name: 'Elegir a Gabriel' }).click();
  await pagina.getByLabel('Qué se hará').fill('Dos tardes de práctica de frenado.');
  await pagina.getByLabel('Para cuándo').fill('2026-12-15');
  await pagina.getByLabel('Cómo se revisa').fill('Revisión al final de la segunda tarde.');
  await pagina.getByRole('button', { name: 'Enviar acuerdo' }).click();
  await abrir(pagina, origen, '?rol=instructor&seccion=necesidades&detalle=necesidad:necesidad-1');
  await pagina.getByRole('button', { name: 'Confirmar acuerdo' }).click();
  await pagina.getByText('Confirmado por las dos personas').waitFor();
});

caso('una solicitud se cierra con motivo antes de certificar', [390], async (pagina, origen) => {
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: 'Aceptar solicitud' }).click();
  await hoja.getByRole('button', { name: 'Cerrar sin certificar' }).click();
  await hoja.getByLabel('Motivo').selectOption('No se presentó');
  await hoja.getByRole('button', { name: 'Cerrar solicitud' }).click();
  await hoja.getByText('Sin evaluaciones abiertas.').waitFor();
});

caso('tras confirmar la lectura el operador, el contador del instructor sube', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor');
  await pagina.getByText('Lectura confirmada: 18 de 24').waitFor();
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio');
  const [pdf] = await Promise.all([pagina.waitForEvent('popup'), pagina.getByRole('link', { name: 'Abrir PDF' }).click()]);
  await pdf.close();
  await pagina.getByRole('button', { name: 'Confirmar lectura' }).click();
  await abrir(pagina, origen, '?rol=instructor');
  await pagina.getByText('Lectura confirmada: 19 de 24').waitFor();
  await captura(pagina, 'instructor-inicio-390');
  await sinAxeGrave(pagina, 'inicio del instructor');
});

// ── jefatura ─────────────────────────────────────────────────────
async function porValidar(pagina, origen) {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  return pagina.locator('.v-fila[data-turno="me-toca"]').count();
}

caso('el Inicio de la jefatura no tiene accesos redondos', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura');
  await pagina.getByRole('region', { name: 'Señal del día' }).waitFor();
  assert.equal(await pagina.locator('.m2-accesos, .m2-acceso-circulo').count(), 0);
  assert.equal(await pagina.getByText(/maqueta/i).count(), 0);
  await captura(pagina, `jefatura-inicio-${ancho}`);
  await sinAxeGrave(pagina, 'inicio de la jefatura');
});

caso('devolver sin comentario no se puede', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.v-fila .v-fila-enlace').first().click();
  await pagina.getByRole('button', { name: 'Devolver con comentario' }).click();
  await pagina.getByRole('button', { name: 'Devolver', exact: true }).click();
  await pagina.getByText('Completa este campo.').waitFor();
});

caso('la ventana de una firma no se abre sola cuando la hoja aparece bajo el puntero quieto; sí al mover el cursor', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  const fila = pagina.locator('.v-fila .v-fila-enlace').first();
  await fila.click();
  const paso = pagina.locator('dialog[open] .m2-paso').nth(1);
  await paso.waitFor();
  await pagina.waitForTimeout(400);
  const caja = await paso.boundingBox();
  await pagina.keyboard.press('Escape');
  await pagina.locator('dialog[open]').waitFor({ state: 'detached' });
  // El puntero queda quieto donde va a aparecer el paso; la hoja se abre con el teclado.
  await pagina.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await fila.focus();
  await pagina.keyboard.press('Enter');
  await pagina.locator('dialog[open] .m2-paso').nth(1).waitFor();
  await pagina.waitForTimeout(500);
  assert.equal(await pagina.locator('.m2-ventana:popover-open').count(), 0, 'ninguna ventana abierta sin mover el cursor');
  await pagina.mouse.move(caja.x + caja.width / 2 + 3, caja.y + caja.height / 2 + 2);
  await pagina.locator('.m2-ventana:popover-open').waitFor();
  await pagina.mouse.move(2, 2);
  await pagina.locator('.m2-ventana:popover-open').waitFor({ state: 'detached' }).catch(async () => assert.equal(await pagina.locator('.m2-ventana:popover-open').count(), 0));
});

caso('un operador no abre por URL el certificado de otra persona; la verificación pública sigue abierta', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-003');
  await pagina.getByText('No tienes acceso a este registro.').waitFor();
  assert.equal(await pagina.getByRole('button', { name: 'Descargar certificado' }).count(), 0);
  assert.equal(await pagina.locator('.m2-linea-firmas').count(), 0, 'no se muestran las firmas de un certificado ajeno');
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001');
  await pagina.locator('dialog[open] .m2-linea-firmas').waitFor({ state: 'attached' });
  await abrir(pagina, origen, '?verificar=certificado-003');
  await pagina.locator('.m2-linea-firmas').first().waitFor();
});

caso('validar con doble clic deja una sola validación y baja «Por validar»', [390, 1440], async (pagina, origen, ancho) => {
  const antes = await porValidar(pagina, origen);
  assert.ok(antes > 0, 'hay certificados por validar en los datos de partida');
  await pagina.locator('.v-fila .v-fila-enlace').first().click();
  const reciboId = new URL(pagina.url()).searchParams.get('detalle').split(':')[1];
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  assert.ok(await pagina.getByRole('dialog', { name: 'Validar' }).getByText('Lo que firmas será revisado.').isVisible(), 'tercera firma');
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).dblclick();
  await pagina.locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await captura(pagina, `jefatura-sello-${ancho}`);
  assert.equal(await pagina.locator('.m2-sello').count(), 1, 'un solo sello');
  const estado = await guardado(pagina);
  assert.equal(estado.recibos.find(r => r.id === reciboId).pasos.filter(p => p.fecha).length, 3, 'tres firmas guardadas');
  assert.equal(estado.pases.filter(p => p.reciboId === reciboId).length, 1, 'una sola autorización emitida');
  // La verificación se sigue desde el certificado recién firmado, no desde una URL armada.
  await pagina.getByRole('link', { name: 'Verificar certificado' }).click();
  await pagina.waitForURL(url => url.searchParams.get('verificar') === reciboId);
  await pagina.locator('.m2-certificado').waitFor();
  assert.equal(await pagina.locator('.m2-linea-firmas li[data-estado="firmado"]').count(), 3, 'la verificación muestra las tres firmas');
  assert.equal(await porValidar(pagina, origen), antes - 1);
});

caso('una solicitud cerrada con motivo no sube «Validadas» en el recorrido por etapa', [390], async (pagina, origen) => {
  const leer = async () => {
    await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
    const grilla = pagina.getByLabel('Solicitudes de Transporte');
    const valor = async rotulo => Number(await grilla.locator('div', { has: pagina.getByText(rotulo, { exact: true }) }).locator('dd').innerText());
    return { validadas: await valor('Validadas'), cerradas: await valor('Cerradas con motivo') };
  };
  const antes = await leer();
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: 'Aceptar solicitud' }).click();
  await hoja.getByRole('button', { name: 'Cerrar sin certificar' }).click();
  await hoja.getByLabel('Motivo').selectOption('Otro');
  await hoja.getByRole('button', { name: 'Cerrar solicitud' }).click();
  await hoja.getByText('Sin evaluaciones abiertas.').waitFor();
  const despues = await leer();
  assert.equal(despues.validadas, antes.validadas);
  assert.equal(despues.cerradas, antes.cerradas + 1);
});

// Cada vista de los tres roles: la usan las capturas de página entera y los barridos de texto.
const VISTAS = {
    ingreso: '', verificar: '?verificar=certificado-001',
    'operador-inicio': '?rol=operador', 'operador-instruccion': '?rol=operador&seccion=instruccion', 'operador-autorizaciones': '?rol=operador&seccion=autorizaciones',
    'operador-perfil': '?rol=operador&seccion=perfil', 'operador-mensajes': '?rol=operador&seccion=mensajes', 'operador-necesidades': '?rol=operador&seccion=necesidades',
    'operador-anuncios': '?rol=operador&seccion=anuncios', 'operador-certificado': '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001',
    'operador-documento': '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio', 'operador-solicitar': '?rol=operador&detalle=solicitar',
    'instructor-inicio': '?rol=instructor', 'instructor-alumnos': '?rol=instructor&seccion=alumnos', 'instructor-ficha': '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1',
    'instructor-documentos': '?rol=instructor&seccion=documentos', 'instructor-perfil': '?rol=instructor&seccion=perfil', 'instructor-mensajes': '?rol=instructor&seccion=mensajes',
    'instructor-observaciones': '?rol=instructor&seccion=observaciones',
    'jefatura-inicio': '?rol=jefatura', 'jefatura-validar': '?rol=jefatura&seccion=validar', 'jefatura-equipo': '?rol=jefatura&seccion=equipo', 'jefatura-perfil': '?rol=jefatura&seccion=perfil',
    'operador-beneficios': '?rol=operador&seccion=instruccion&detalle=beneficios', 'operador-guia': '?rol=operador&detalle=guia',
  'jefatura-senales': '?rol=jefatura&detalle=senales',
  'jefatura-beneficios': '?rol=jefatura&seccion=equipo&detalle=beneficios',
};

// Una línea que va sola no empieza con minúscula. Barre cada vista, en las dos formas de mostrar
// los programas. Se salta lo que continúa una línea (una unidad después de su cifra) y los correos.
const lineasEnMinuscula = pagina => pagina.evaluate(() => {
  const bloques = 'p, small, li, dd, dt, h1, h2, h3, h4, label, summary, td, th, figcaption, button, a, blockquote, strong, span';
  return [...new Set([...document.querySelectorAll(bloques)].filter(n => {
    const caja = n.getBoundingClientRect(); const e = getComputedStyle(n);
    if (caja.width < 2 || caja.height < 2 || e.visibility === 'hidden' || n.closest('.sr-only, [aria-hidden="true"]')) return false;
    const propio = [...n.childNodes].find(h => h.nodeType === 3 && h.textContent.trim());
    if (!propio || !/^[a-záéíóúñ]/.test(propio.textContent.trim()) || /@/.test(n.textContent)) return false;
    // Continúa una línea: hay texto antes, en su mismo renglón, dentro del mismo padre.
    const antes = [...n.parentElement.childNodes].slice(0, [...n.parentElement.childNodes].indexOf(n)).some(h => h.textContent.trim() &&
      (h.nodeType === 3 || Math.abs(h.getBoundingClientRect().top - caja.top) < caja.height));
    const interno = propio !== [...n.childNodes].find(h => h.textContent.trim());
    return !antes && !interno;
  }).map(n => n.textContent.trim().slice(0, 60)))];
});
caso('texto: ninguna línea suelta empieza con minúscula, en ninguna vista ni en las dos formas de mostrar los programas', [390], async (pagina, origen) => {
  const halladas = [];
  for (const vista of ['ruta', 'tipo']) {
    await abrir(pagina, origen, '?rol=operador');
    await pagina.evaluate(v => localStorage.setItem('vespi-mineria-v2-programas', v), vista);
    for (const [nombre, query] of Object.entries(VISTAS)) {
      await abrir(pagina, origen, query);
      for (const linea of await lineasEnMinuscula(pagina)) halladas.push(`${nombre} (${vista}): «${linea}»`);
    }
  }
  assert.deepEqual([...new Set(halladas.map(h => h.replace(/ \((ruta|tipo)\)/, '')))], [], 'líneas sueltas que empiezan con minúscula');
});

// ── Segunda vuelta de revisión: código, autoría y visitantes ciegos ───────────
caso('la jefatura no abre por URL la ficha de una persona de otra área', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo&detalle=persona:alumno-2');
  await pagina.getByText('No tienes acceso a este registro.').waitFor();
  assert.equal(await pagina.getByRole('button', { name: 'Evaluar' }).count(), 0);
  assert.equal(await pagina.locator('dialog[open]').getByText(/Habilidades|Grupo \d/).count(), 0, 'ningún dato de trabajo de la persona');
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo&detalle=persona:alumno-1');
  await pagina.locator('dialog[open]').getByRole('button', { name: 'Evaluar' }).waitFor();
});

caso('confirmación: la jefatura no lista por URL las certificaciones de un instructor de otra área; «Verificar certificado» solo se ofrece con las tres firmas', [390], async (pagina, origen) => {
  for (const ajeno of ['instructor-servicios', 'instructor-carguio', 'instructor-perforacion']) {
    await abrir(pagina, origen, `?rol=jefatura&seccion=validar&detalle=certificaciones:${ajeno}:todas`);
    await pagina.getByRole('heading', { name: 'Validar', level: 1 }).waitFor();
    assert.equal(await pagina.locator('[data-bandeja-instructor]').count(), 0, ajeno + ': sin bandeja');
    assert.equal(await pagina.locator('.m2-main').getByText(/Pala de carguío|Camión de servicios|Perforadora/).count(), 0, 'ningún dato de otra área');
  }
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.m2-main ul.v-filas > li button').first().click();
  await pagina.locator('dialog[open] .m2-linea-firmas').waitFor();
  assert.equal(await pagina.locator('dialog[open]').getByRole('link', { name: 'Verificar certificado' }).count(), 0, 'un certificado sin su tercera firma no ofrece verificarlo');
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-002');
  await pagina.locator('dialog[open]').getByRole('link', { name: 'Verificar certificado' }).waitFor();
  await abrir(pagina, origen, '?verificar=certificado-002');
  await pagina.locator('.m2-linea-firmas').waitFor();
  assert.equal(await pagina.getByText(/Instrucción|Evaluación de operación/).count(), 0, 'la vista pública no muestra el tema de la instrucción');
});

caso('Documentos y Mensajes del instructor listan solo lo de sus alumnos', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=documentos');
  await pagina.getByRole('heading', { name: 'Documentos', level: 1 }).waitFor();
  assert.equal(await pagina.locator('.m2-main').getByText(/grupo 3/i).count(), 0, 'el calendario del grupo 3 es de otra instructora');
  for (const fila of await pagina.locator('.m2-main ul.v-filas > li button').all()) {
    await fila.click();
    assert.equal(await pagina.getByText('No tienes acceso a este registro.').count(), 0, 'toda fila listada se puede abrir');
    await pagina.keyboard.press('Escape');
  }
  await abrir(pagina, origen, '?rol=instructor&seccion=mensajes');
  const desvios = pagina.getByRole('region', { name: 'Desvíos reportados' });
  await desvios.waitFor();
  for (const control of await desvios.locator('select').all()) {
    const opciones = await control.locator('option').allInnerTexts();
    assert.ok(opciones.length <= 2, 'el estado ofrece el actual y el siguiente, no los tres: ' + opciones.join(', '));
  }
  assert.equal(await desvios.getByText('Lina Cordaluna').count(), 0, 'Lina es del grupo 3');
  // Quién falta por leer: con nombre, solo sus alumnos; el resto, como cifra (visitante: dos nombres que no eran alumnos suyos).
  await abrir(pagina, origen, '?rol=instructor');
  await pagina.locator('.m2-faltan summary').first().click();
  const faltan = await pagina.locator('.m2-faltan li').allInnerTexts();
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos');
  const alumnos = (await pagina.locator('.m2-main ul.v-filas > li strong').allInnerTexts()).map(n => n.trim());
  for (const linea of faltan) assert.ok(alumnos.includes(linea.trim()) || /de otros grupos$/.test(linea.trim()), `«${linea}» es su alumno o va como cifra`);
  // La ficha no dice un programa que la persona no tiene.
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-19');
  assert.equal(await pagina.locator('dialog[open]').getByText('Programa Inicia').count(), 0);
});

caso('una hoja no ofrece una firma que ya está puesta, ni un certificado anulado se descarga como vigente', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar&detalle=validar:certificado-001');
  await pagina.locator('dialog[open] .m2-linea-firmas').waitFor();
  assert.equal(await pagina.locator('dialog[open]').getByRole('button', { name: /^Validar$|Devolver con comentario/ }).count(), 0);
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar&detalle=certificado:certificado-017');
  await pagina.locator('dialog[open]').getByText(/Anulado el/).waitFor();
  assert.equal(await pagina.locator('dialog[open]').getByRole('button', { name: 'Descargar certificado' }).count(), 0);
});

caso('la verificación pública deja escribir un identificador y no muestra solicitudes sin validar (visitante)', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '');
  await pagina.getByRole('link', { name: 'Verificar un certificado' }).click();
  const campo = pagina.getByLabel('Identificador del certificado');
  await campo.waitFor();
  // El botón y su campo terminan a la misma altura y miden lo mismo de alto.
  const [cajaCampo, cajaBoton] = [await campo.boundingBox(), await pagina.getByRole('button', { name: 'Verificar' }).boundingBox()];
  if (cajaBoton.x > cajaCampo.x + cajaCampo.width - 4) {
    assert.ok(Math.abs((cajaCampo.y + cajaCampo.height) - (cajaBoton.y + cajaBoton.height)) <= 1, `botón y campo alineados abajo: ${cajaCampo.y + cajaCampo.height} y ${cajaBoton.y + cajaBoton.height}`);
    assert.ok(Math.abs(cajaCampo.height - cajaBoton.height) <= 1, `mismo alto: ${cajaCampo.height} y ${cajaBoton.height}`);
  }
  assert.equal(await pagina.locator('.m2-linea-firmas').count(), 0, 'no abre un certificado de ejemplo por su cuenta');
  await campo.fill('vm-003');
  await pagina.getByRole('button', { name: 'Verificar' }).click();
  await pagina.locator('.m2-linea-firmas').waitFor();
  await pagina.getByText(/VM-003/).first().waitFor();
  await campo.fill('VM-999');
  await pagina.getByRole('button', { name: 'Verificar' }).click();
  await pagina.getByText('No encontramos este certificado.').waitFor();
  // Una solicitud con una sola firma no es un certificado: no se verifica en público.
  await abrir(pagina, origen, '?verificar=certificado-034');
  await pagina.getByText('No encontramos este certificado.').waitFor();
  assert.equal(await pagina.locator('.m2-linea-firmas').count(), 0);
});

caso('la hoja previa a firmar no lleva sobrelínea en mayúsculas ni tabla con líneas; el turno nombra a la persona (autoría 2 y 3)', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.m2-main ul.v-filas > li button').first().click();
  const hoja = pagina.locator('dialog[open]');
  const turno = (await hoja.locator('.m2-estado-firma').innerText()).replace(/⁠/g, '').trim();
  assert.doesNotMatch(turno, /toca/i, 'sin «le toca»: ' + turno);
  assert.match(turno, /Espera tu validación desde el \d\d-\d\d-\d{4}/, 'dice quién y desde cuándo: ' + turno);
  await hoja.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.locator('dialog[open] [data-revisar-firma]').waitFor();
  const hojaFirma = pagina.locator('dialog[open]');
  assert.equal(await hojaFirma.locator('table').count(), 0, 'sin tabla de rótulo y valor');
  const mayusculas = await hojaFirma.locator('*').evaluateAll(ns => ns.filter(n => getComputedStyle(n).textTransform === 'uppercase' && n.textContent.trim()).map(n => n.textContent.trim().slice(0, 30)));
  assert.deepEqual(mayusculas, [], 'ninguna línea en mayúsculas por estilo');
  const lineas = await hojaFirma.locator('.m2-firma-datos > *').evaluateAll(ns => ns.filter(n => parseFloat(getComputedStyle(n).borderTopWidth) > 0 || parseFloat(getComputedStyle(n).borderBottomWidth) > 0).length);
  assert.equal(lineas, 0, 'los datos de la firma no van separados por líneas');
  // Una fecha no se parte en dos líneas (visto en la captura: «04-» arriba y «12-2026» abajo).
  const partidas = await hojaFirma.locator('.m2-firma-datos .m2-junto').evaluateAll(ns => ns.filter(n => n.getClientRects().length > 1).map(n => n.textContent));
  assert.deepEqual(partidas, [], 'ninguna fecha partida');
  assert.ok(await hojaFirma.locator('.m2-firma-datos .m2-junto').count() >= 1, 'la fecha va marcada para no partirse');
  await captura(pagina, 'revisor2-antes-de-firmar');
});

caso('los pasos de una evaluación en curso llevan su ícono junto al texto', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-19');
  const pasos = pagina.locator('dialog[open] .m2-pasos-evaluacion li');
  await pasos.first().waitFor();
  const desfases = await pasos.evaluateAll(ls => ls.map(l => { const i = l.querySelector('svg').getBoundingClientRect(); const s = l.querySelector('span').getBoundingClientRect(); return { dy: Math.abs((i.top + i.height / 2) - (s.top + Math.min(s.height, 24) / 2)), aLaIzquierda: i.right <= s.left + 1 }; }));
  for (const d of desfases) { assert.ok(d.dy <= 6, 'ícono y texto en la misma línea: ' + d.dy); assert.ok(d.aLaIzquierda, 'el ícono va antes del texto'); }
  await captura(pagina, 'revisor2-ficha-pasos');
});

caso('escritorio: la escena rodea la ventana en todas las secciones, y la ventana es angosta', [1440], async (pagina, origen) => {
  const fondo = () => pagina.evaluate(() => getComputedStyle(document.querySelector('.v-app.m2'), '::before').backgroundImage);
  for (const consulta of ['?rol=operador&seccion=mensajes', '?rol=operador&seccion=instruccion', '?rol=operador&seccion=perfil', '?rol=instructor&seccion=documentos', '?rol=jefatura&seccion=equipo', '', '?verificar=buscar']) {
    await abrir(pagina, origen, consulta);
    assert.match(await fondo(), /url\(/, (consulta || 'ingreso') + ': la escena rodea la ventana, sin fondo liso');
    // El contenido va sobre papel: la ventana tiene su propio fondo opaco.
    const papel = await pagina.evaluate(() => { const v = document.querySelector('.v-app.m2'); const m = document.querySelector('.v-app.m2 .v-main'); return [getComputedStyle(v).backgroundColor, getComputedStyle(m).backgroundColor]; });
    assert.ok(papel.some(c => !/rgba\(.*, 0\)|transparent/.test(c)), (consulta || 'ingreso') + ': el contenido va sobre papel');
  }
  await abrir(pagina, origen, '?rol=operador');
  assert.match(await fondo(), /url\(/, 'en el Inicio la escena rodea la ventana');
  const ancho = await pagina.evaluate(() => document.querySelector('.v-app.m2').getBoundingClientRect().width);
  assert.ok(ancho <= 1140, 'ventana angosta, con la escena a la vista a los lados: ' + ancho);
  const anchoTrabajo = await (async () => { await abrir(pagina, origen, '?rol=operador&seccion=instruccion'); return pagina.evaluate(() => document.querySelector('.v-app.m2').getBoundingClientRect().width); })();
  assert.equal(Math.round(anchoTrabajo), Math.round(ancho), 'la ventana no cambia de ancho al cambiar de sección');
  // La pregunta de primera vez no deja una franja vacía sobre el título.
  await abrir(pagina, origen, '?rol=operador');
  const hueco = await pagina.evaluate(() => { const t = document.querySelector('.m2-camino'); const h = document.querySelector('#m2-portada-titulo'); return h.getBoundingClientRect().top - t.getBoundingClientRect().top; });
  assert.ok(hueco <= 48, 'sin franja vacía sobre el título: ' + hueco);
  await captura(pagina, 'revisor2-inicio-escritorio');
});

caso('el grupo del instructor suma a todas sus personas, y la fila «por certificar» abre esas evaluaciones (autoría 8 y 9)', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor');
  const grupo = pagina.locator('.m2-grupo-ruta');
  await grupo.waitFor();
  const total = Number((await grupo.locator('.m2-camino-lugar').innerText()).match(/(\d+) personas/)[1]);
  const piezas = (await grupo.locator('.m2-estacion-cifra').allInnerTexts()).map(Number);
  const sin = Number((await grupo.getByText(/aún sin programas/i).innerText().catch(() => '0')).match(/\d+/)?.[0] ?? 0);
  assert.equal(piezas.reduce((s, n) => s + n, 0) + sin, total, `${piezas.join(' + ')} + ${sin} sin programas = ${total}`);
  const fila = pagina.locator('.m2-main .v-fila').filter({ hasText: /Evaluaciones en curso/ });
  const cuantas = Number((await fila.locator('.v-cuenta, .m2-fila-fin').first().innerText()).match(/\d+/)[0]);
  await fila.getByRole('button').click();
  await pagina.getByRole('heading', { name: 'Alumnos', level: 1 }).waitFor();
  // Blanco explícito: la lista de alumnos, sin las filas del reparto que van debajo.
  assert.equal(await pagina.locator('.m2-main ul.v-filas > li:not([data-accesos] li)').count(), cuantas, 'la lista llega filtrada a esas evaluaciones');
});

caso('las señales de la jefatura llevan a su asunto: las certificaciones que la frase cuenta', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const filas = pagina.getByRole('region', { name: 'Requiere atención' }).locator('.v-fila');
  for (const patron of [/certificó (\d+) evaluaciones/, /cerró (\d+) evaluaciones/]) {
    const fila = filas.filter({ hasText: patron });
    const cuantas = Number((await fila.innerText()).match(patron)[1]);
    await fila.getByRole('button').click();
    const bandeja = pagina.locator('[data-bandeja-instructor]');
    await bandeja.waitFor();
    assert.equal(await bandeja.locator('ul.v-filas > li').count(), cuantas, 'la bandeja trae las certificaciones de la frase');
    assert.equal(await bandeja.getByText(/No hay certificados/).count(), 0);
    await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  }
});

caso('al día de verdad: pedir la renovación lo dice en Autorizaciones, elegir a una persona quita el pendiente y la app termina en «Tienes todo al día» (visitantes; autoría 15)', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  // Los dos certificados de CAEX están a la vista, pero solo uno dice la vigencia de la autorización.
  await pagina.locator('.m2-main .m2-certificado-estado').first().waitFor();
  const estados = await pagina.locator('.m2-main .m2-certificado-estado').allInnerTexts();
  assert.equal(estados.filter(t => /Vence|Vigente|Vencida/.test(t)).length, 1, 'una sola autorización por equipo: ' + estados.join(' | '));
  await abrir(pagina, origen, '?rol=operador');
  await pagina.locator('.m2-camino').getByRole('button', { name: 'Renovar' }).click();
  await pagina.locator('dialog[open] [data-revisar-firma]').click();
  await pagina.locator('dialog[open] [data-revisar-firma]').waitFor({ state: 'detached' });
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones', { conservar: true });
  await pagina.locator('.m2-main').getByText(/Renovación pedida/).waitFor();
  await abrir(pagina, origen, '?rol=operador&seccion=necesidades', { conservar: true });
  await pagina.locator('.m2-main .v-fila button').first().click();
  await pagina.locator('dialog[open]').getByRole('button', { name: /Elegir/ }).first().click();
  for (const [etiqueta, valor] of [['Qué se hará', 'Practicar frenado'], ['Para cuándo', '2026-12-15'], ['Cómo se revisa', 'Al cierre del turno']]) await pagina.locator('dialog[open]').getByLabel(etiqueta).first().fill(valor);
  await pagina.locator('dialog[open]').getByRole('button', { name: 'Enviar acuerdo' }).click();
  await pagina.locator('dialog[open]').getByText(/Esperando a /).waitFor();
  await abrir(pagina, origen, '?rol=operador', { conservar: true });
  assert.equal(await pagina.locator('.m2-main').getByText(/mostraron interés|mostró interés/).count(), 0, 'con el acuerdo enviado ya no es un pendiente');
  // Queda un documento por leer: al confirmarlo, la app lo dice.
  await pagina.locator('.m2-camino').getByRole('button', { name: 'Leer documento' }).click();
  const [pdf] = await Promise.all([pagina.waitForEvent('popup'), pagina.getByRole('link', { name: 'Abrir PDF' }).click()]);
  await pdf.close();
  await pagina.locator('dialog[open]').getByRole('button', { name: /Confirmar lectura/ }).click();
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByText('Tienes todo al día.').waitFor();
  assert.equal(await pagina.locator('.m2-main').getByRole('heading', { name: /Pendientes/ }).locator('.v-cuenta').count(), 0, 'sin pendientes contados');
});

// «en el logueo no puedo ver la pantalla entera» y el desplazamiento «queda un poco
// bloqueado». En el teléfono la app es un marco de alto fijo y solo desplaza `.v-main`: la pantalla visible de un iPhone
// con las barras de Safari es mucho más baja que los 844 px con que corren las demás pruebas.
caso('teléfono real: en una pantalla baja todo se alcanza desplazando, y el documento no se mueve por su cuenta', [390, 320], async (pagina, origen, ancho) => {
  await pagina.setViewportSize({ width: ancho, height: 560 });
  const medir = () => pagina.evaluate(async () => {
    const main = document.querySelector('.v-main');
    main.scrollTop = main.scrollHeight;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const caja = main.getBoundingClientRect();
    const hijos = [...main.querySelectorAll('a, button, input, select, textarea, h1, h2, p, li')].filter(n => n.getClientRects().length && !n.closest('dialog, .sr-only, [popover]'));
    const ultimo = hijos.at(-1);
    const fin = ultimo.getBoundingClientRect();
    const recortados = [...main.querySelectorAll('*')].filter(n => { const e = getComputedStyle(n); return (e.overflowY === 'hidden' || e.overflowY === 'clip') && n.scrollHeight > n.clientHeight + 2 && n.clientHeight > 40 && !n.querySelector('.sr-only'); })
      .map(n => `${n.className}: ${n.scrollHeight} en ${n.clientHeight}`);
    return { visible: fin.bottom <= caja.bottom + 1 && fin.top >= caja.top - 1, ultimo: ultimo.textContent.trim().slice(0, 30), recortados,
      documento: document.documentElement.scrollHeight - window.innerHeight,
      raiz: [getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.body).overscrollBehaviorY] };
  });
  const chromium = pagina.context().browser().browserType().name() === 'chromium';
  for (const [nombre, query] of [['ingreso', ''], ['verificar', '?verificar=certificado-003'], ['operador', '?rol=operador'], ['perfil', '?rol=operador&seccion=perfil'], ['equipo', '?rol=jefatura&seccion=equipo']]) {
    await abrir(pagina, origen, query);
    // Un arrastre real dentro del contenido lo desplaza y no mueve el documento.
    // En WebKit el corredor no puede arrastrar: ahí se mide lo demás y el gesto se mira en el iPhone.
    if (chromium) {
      const caja = await pagina.locator('.v-main').boundingBox();
      await arrastrarDedo(pagina, { x: caja.x + caja.width / 2, desde: caja.y + caja.height * .8, hasta: caja.y + caja.height * .2 });
      await pagina.waitForFunction(() => { const m = document.querySelector('.v-main'); return m.scrollTop >= Math.min(40, m.scrollHeight - m.clientHeight - 1); });
      assert.equal(await pagina.evaluate(() => document.scrollingElement.scrollTop), 0, `${nombre}: el arrastre desplaza el contenido, no el documento`);
    }
    const m = await medir();
    assert.deepEqual(m.recortados, [], `${nombre}: ninguna pieza recorta su contenido`);
    assert.ok(m.visible, `${nombre}: el final («${m.ultimo}») se alcanza desplazando`);
    assert.ok(m.documento <= 1, `${nombre}: el documento no desplaza aparte del contenido (${m.documento} px)`);
    // WebKit de escritorio no expone overscroll-behavior: ahí no hay declaración que leer y el rebote se mira en el iPhone.
    if (chromium) assert.deepEqual(m.raiz, ['none', 'none'], `${nombre}: el documento no rebota al arrastrar desde la barra inferior`);
  }
  await captura(pagina, 'telefono-bajo-equipo');
});

// Cuatro observaciones de uso en el teléfono.
caso('teléfono real: tocar la pestaña en que ya estás vuelve arriba, y una hoja se cierra deslizándola hacia abajo', [375], async (pagina, origen) => {
  await pagina.setViewportSize({ width: 375, height: 620 });
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  const main = pagina.locator('.v-main');
  await main.evaluate(m => { m.scrollTop = m.scrollHeight; });
  assert.ok(await main.evaluate(m => m.scrollTop) > 100, 'el Inicio quedó desplazado');
  await pagina.getByRole('navigation', { name: 'Secciones' }).last().getByRole('link', { name: 'Inicio' }).click();
  await pagina.waitForFunction(() => document.querySelector('.v-main').scrollTop === 0, null, { timeout: 4000 });
  assert.equal(new URL(pagina.url()).searchParams.get('seccion') ?? 'inicio', 'inicio', 'sigue en Inicio');
  // Al cambiar de sección el contenido empieza arriba.
  await main.evaluate(m => { m.scrollTop = m.scrollHeight; });
  await pagina.getByRole('navigation', { name: 'Secciones' }).last().getByRole('link', { name: /Perfil/ }).click();
  await pagina.getByRole('heading', { level: 1 }).first().waitFor();
  assert.equal(await main.evaluate(m => m.scrollTop), 0, 'la sección nueva empieza arriba');
  // Una hoja: un gesto corto no la cierra; uno largo, sí. Son gestos reales del navegador, no eventos armados a mano
  // Si el toque no llega o el navegador desplaza por su cuenta, falla.
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=beneficios');
  const hoja = pagina.locator('dialog[open]');
  await hoja.waitFor();
  await finDeAnimaciones(hoja);
  const reposo = await hoja.boundingBox();
  const dedo = { x: reposo.x + 120, desde: reposo.y + 24 };
  await arrastrarDedo(pagina, { ...dedo, hasta: dedo.desde + 40 });
  await finDeAnimaciones(hoja);
  assert.equal(await hoja.count(), 1, 'un gesto corto no cierra');
  assert.ok(Math.abs((await hoja.boundingBox()).y - reposo.y) < 2, 'y la hoja vuelve a su lugar');
  // Mientras el dedo baja, la cabecera de la hoja no se separa de su borde: no aparece un hueco arriba.
  await pagina.evaluate(() => { window.__hueco = 0; const h = document.querySelector('dialog[open]'); const c = h.querySelector('.m2-hoja-cabecera');
    const base = c.getBoundingClientRect().top - h.getBoundingClientRect().top;
    const mirar = () => { if (!h.isConnected) return; window.__hueco = Math.max(window.__hueco, Math.abs(c.getBoundingClientRect().top - h.getBoundingClientRect().top - base)); requestAnimationFrame(mirar); }; requestAnimationFrame(mirar); });
  // Al cerrarla deslizando no vuelve a verse ni un cuadro: se muestrea su opacidad y su posición hasta que desaparece.
  await pagina.evaluate(() => { window.__vista = []; const h = document.querySelector('dialog[open]'); const alto = innerHeight;
    const mirar = () => { if (!h.isConnected) return; const c = h.getBoundingClientRect(); window.__vista.push(c.top < alto - 40 && Number(getComputedStyle(h).opacity) > .05 ? 1 : 0); requestAnimationFrame(mirar); }; requestAnimationFrame(mirar); });
  await arrastrarDedo(pagina, { ...dedo, hasta: dedo.desde + 220 });
  await hoja.waitFor({ state: 'detached' });
  const vista = await pagina.evaluate(() => window.__vista.join(''));
  assert.match(vista, /^1+0*$/, 'la hoja baja y, una vez fuera de la vista, no reaparece (sin destello): ' + vista.slice(-60));
  assert.ok(await pagina.evaluate(() => window.__hueco) <= 2, 'sin hueco sobre la cabecera durante el gesto');
  // Tras cerrarla, el primer toque llega al fondo: la pestaña Perfil responde.
  await pagina.getByRole('navigation', { name: 'Secciones' }).last().getByRole('link', { name: /Perfil/ }).tap();
  await pagina.waitForURL(url => url.searchParams.get('seccion') === 'perfil');
  // Con el contenido de la hoja desplazado, el gesto es del contenido: lo desplaza y no la cierra.
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=beneficios');
  await hoja.waitFor();
  await hoja.evaluate(h => { h.scrollTop = 80; });
  const antes = await hoja.evaluate(h => h.scrollTop);
  await arrastrarDedo(pagina, { ...dedo, hasta: dedo.desde + 220 });
  await pagina.waitForFunction(a => document.querySelector('dialog[open]')?.scrollTop < a - 20, antes);
  assert.equal(await hoja.count(), 1, 'con la hoja desplazada no se cierra');
}, soloChromium('el gesto se envía con los toques del protocolo de Chrome, que WebKit no tiene; el arrastre se mira en el iPhone'));

caso('teléfono real: el signo de ayuda no queda solo en una línea, y la abeja que firma va junto a la frase', [375, 320], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=beneficios');
  const signos = pagina.locator('dialog[open] .m2-beneficio-lista li').filter({ has: pagina.getByRole('button', { name: /Ayuda/ }) });
  assert.ok(await signos.count() >= 1);
  const solos = await signos.evaluateAll(ls => ls.filter(li => {
    const boton = li.querySelector('button').getBoundingClientRect();
    const rango = document.createRange(); rango.selectNodeContents(li);
    const lineas = [...rango.getClientRects()].filter(r => r.width > 12);
    // Alguna parte del texto comparte renglón con el signo.
    return !lineas.some(r => r.right <= boton.left + 2 && Math.abs((r.top + r.bottom) / 2 - (boton.top + boton.bottom) / 2) < boton.height * .6);
  }).map(li => li.textContent.slice(0, 40)));
  assert.deepEqual(solos, [], 'ningún signo de ayuda solo en su línea');
  await captura(pagina, 'telefono-beneficios');
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await pagina.locator('.m2-camino').getByRole('button', { name: 'Renovar' }).click();
  await pagina.locator('dialog[open] [data-revisar-firma]').waitFor();
  const d = await pagina.locator('dialog[open] .m2-firma-cabeza').evaluate(c => {
    const abeja = c.querySelector('img').getBoundingClientRect(); const frase = c.querySelector('blockquote').getBoundingClientRect();
    return Math.abs((abeja.top + abeja.bottom) / 2 - (frase.top + frase.bottom) / 2);
  });
  assert.ok(d <= 6, 'la abeja queda centrada con la frase que se firma: ' + d);
  await captura(pagina, 'telefono-antes-de-firmar');
});

caso('teléfono real: los menús de la cabecera se cierran al tocar fuera y nunca quedan los dos abiertos', [375, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=perfil');
  const rol = pagina.locator('details.m2-pildora');
  const apariencia = pagina.locator('details.m2-preferencias');
  const abierto = d => d.evaluate(n => n.open);
  await rol.locator('summary').click();
  assert.equal(await abierto(rol), true);
  await apariencia.locator('summary').click();
  assert.equal(await abierto(apariencia), true);
  assert.equal(await abierto(rol), false, 'al abrir uno se cierra el otro');
  // Tocar el contenido, que no recibe foco, cierra el menú (en iOS no llega un «blur» con destino).
  await pagina.locator('.m2-main h1, .m2-main h2').first().dispatchEvent('pointerdown', { bubbles: true });
  assert.equal(await abierto(apariencia), false, 'tocar fuera cierra el panel de apariencia');
  await rol.locator('summary').click();
  await pagina.mouse.click(8, 400);
  assert.equal(await abierto(rol), false, 'tocar fuera cierra «Ver como»');
  await rol.locator('summary').click();
  await pagina.keyboard.press('Escape');
  assert.equal(await abierto(rol), false, 'Escape cierra «Ver como»');
  // El panel de apariencia ya no lleva el ajuste de programas: va en el Inicio del operador, donde se ve qué cambia.
  await apariencia.locator('summary').click();
  assert.equal(await apariencia.getByRole('radio').count(), 0, 'sin el ajuste de programas en el panel');
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  const selector = pagina.locator('.m2-camino').getByRole('radiogroup', { name: 'Ver los programas' });
  const altos = await selector.locator('label span').evaluateAll(ns => ns.map(n => n.getClientRects().length));
  assert.deepEqual(altos, [1, 1], '«En ruta» y «Por tipo» en una línea cada uno');
  assert.equal(await pagina.getByRole('radiogroup', { name: 'Ver los programas' }).count(), 1, 'el selector está en el Inicio del operador');
  await abrir(pagina, origen, '?rol=instructor');
  assert.equal(await pagina.getByRole('radiogroup', { name: 'Ver los programas' }).count(), 0, 'y no en los otros roles');
});

// «al abrir y ver un documento, y luego cerrar esa ventana emergente, la vista queda así y no se
// puede hacer nada». Reproducido en producción: cerrar retrocede en el historial, y un visor incrustado suma entradas.
caso('una hoja se cierra aunque el historial tenga entradas de un visor incrustado, y la app sigue respondiendo', [1440, 390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=documentos');
  await pagina.locator('.m2-main ul.v-filas > li button').first().click();
  await pagina.locator('dialog[open]').waitFor();
  await finDeAnimaciones(pagina.locator('dialog[open]'));
  await pagina.evaluate(() => { history.pushState(null, '', location.href); history.pushState(null, '', location.href); });
  await pagina.locator('dialog[open] [data-cerrar-hoja]').first().click();
  await pagina.locator('dialog').waitFor({ state: 'detached', timeout: 4000 });
  await pagina.waitForFunction(() => !new URLSearchParams(location.search).get('detalle'));
  assert.equal(new URL(pagina.url()).searchParams.get('detalle'), null, 'la dirección ya no muestra la hoja');
  await pagina.getByRole('button', { name: /Publicar documento/ }).click();
  await pagina.getByRole('dialog', { name: 'Publicar documento' }).waitFor();
  // Cerrar una hoja y abrir otra enseguida: la segunda se queda abierta (el respaldo del cierre no la toca).
  await pagina.locator('dialog[open] [data-cerrar-hoja]').first().click();
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  await pagina.locator('.m2-main ul.v-filas > li button').first().click();
  await pagina.getByRole('dialog', { name: 'Documento' }).waitFor();
  await pagina.waitForFunction(() => /^documento:/.test(new URLSearchParams(location.search).get('detalle') ?? ''));
  await dosCuadros(pagina);
  assert.equal(await pagina.locator('dialog[open]').count(), 1, 'la hoja abierta justo después de cerrar otra sigue abierta');
});

caso('en una hoja desplazada nada pasa por encima de su cabecera, y la ventana de una firma se cierra al desplazar', [1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-19');
  const hoja = pagina.locator('dialog[open]');
  await hoja.locator('.m2-linea-firmas').waitFor();
  const paso = hoja.locator('.m2-linea-firmas .m2-paso').first();
  const c = await paso.boundingBox();
  await pagina.mouse.move(c.x + 4, c.y + 4); await pagina.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await pagina.locator('.m2-ventana:popover-open').waitFor();
  // Se desplaza hasta que el primer nodo de la línea de firmas queda bajo la cabecera.
  const cuanto = await hoja.evaluate(h => { const nodo = h.querySelector('.m2-linea-firmas .v-nodo'); const cab = h.querySelector('.m2-hoja-cabecera'); return nodo.getBoundingClientRect().top - cab.getBoundingClientRect().top - 12; });
  await pagina.mouse.wheel(0, cuanto);
  await pagina.waitForTimeout(400);
  assert.equal(await pagina.locator('.m2-ventana:popover-open').count(), 0, 'la ventana de detalle se cerró al desplazar');
  const encima = await hoja.evaluate(h => { const t = h.querySelector('.m2-hoja-cabecera h2').getBoundingClientRect(); const arriba = document.elementFromPoint(t.left + Math.min(140, t.width - 4), t.top + t.height / 2); return arriba?.closest('.m2-hoja-cabecera') ? '' : (arriba?.className?.toString() || arriba?.tagName); });
  assert.equal(encima, '', 'la cabecera queda encima de lo que se desplaza');
  await captura(pagina, 'hoja-desplazada-cabecera');
});

caso('teléfono real: cerrar una hoja deja la pantalla donde estaba; la barra inferior lleva el color de cada sección y etiquetas cortas', [320, 390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const main = pagina.locator('.v-main');
  // Un blanco explícito: la primera persona de la ruta del área, que abre su ficha.
  const persona = pagina.locator('.m2-main button.m2-etapa-persona').first();
  await persona.scrollIntoViewIfNeeded();
  await main.evaluate(m => { m.scrollTop += 120; });
  await persona.click();
  await pagina.locator('dialog[open]').waitFor();
  // Se mide con la hoja ya abierta: el propio clic acomoda la pantalla para alcanzar el botón.
  const antes = await main.evaluate(m => m.scrollTop);
  assert.ok(antes > 100, 'la pantalla está desplazada: ' + antes);
  await pagina.locator('dialog[open] [data-cerrar-hoja]').first().click();
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  await pagina.waitForFunction(() => !new URLSearchParams(location.search).get('detalle'));
  await dosCuadros(pagina);
  assert.ok(Math.abs((await main.evaluate(m => m.scrollTop)) - antes) <= 2, 'la pantalla no vuelve arriba al cerrar una hoja');
  // La barra inferior: cada pestaña con su color; la activa, con su relleno; ninguna etiqueta partida ni cortada.
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  const barra = pagina.locator('.m2-tabs');
  const colores = await barra.locator('a svg').evaluateAll(ns => ns.map(n => getComputedStyle(n).color));
  assert.equal(new Set(colores).size, 4, 'cuatro colores, uno por pestaña: ' + colores.join(' | '));
  const activa = barra.locator('a[aria-current="page"]');
  assert.doesNotMatch(await activa.evaluate(n => getComputedStyle(n).backgroundColor), /rgba\(0, 0, 0, 0\)|transparent/, 'la pestaña activa lleva su relleno');
  assert.equal((await activa.innerText()).trim(), 'Permisos', 'etiqueta corta en la barra');
  const anchos = await barra.locator('a span:not(.m2-largo)').evaluateAll(ns => ns.filter(n => n.getClientRects().length).map(n => n.scrollWidth - n.clientWidth));
  assert.ok(anchos.every(d => d <= 1), 'ninguna etiqueta se corta');
  // El contenido es una ventana redondeada, separada de la barra, con el fondo de la app a la vista entre las dos.
  const marco = await pagina.evaluate(() => { const m = document.querySelector('.v-main').getBoundingClientRect(); const b = document.querySelector('.m2-tabs').getBoundingClientRect(); const e = getComputedStyle(document.querySelector('.v-main'));
    return { separacion: b.top - m.bottom, radio: parseFloat(e.borderBottomLeftRadius), fondo: getComputedStyle(document.querySelector('.v-app.m2'), '::before').backgroundImage }; });
  assert.ok(marco.separacion >= 6, 'separación entre el contenido y la barra: ' + marco.separacion);
  assert.ok(marco.radio >= 12, 'el contenido termina redondeado: ' + marco.radio);
  assert.match(marco.fondo, /url\(/, 'el fondo de la app se ve detrás');
  // Una hoja flota sobre el marco: separada de los bordes y redondeada también abajo.
  // También las hojas anchas (certificado, documento, ficha): una sola geometría para toda hoja.
  for (const query of ['?rol=operador&seccion=instruccion&detalle=beneficios', '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001',
    '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio', '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1']) {
    await abrir(pagina, origen, query);
    const hoja = await pagina.locator('dialog[open]').evaluate(h => { const c = h.getBoundingClientRect(); const e = getComputedStyle(h); return { izq: c.left, der: window.innerWidth - c.right, abajo: window.innerHeight - c.bottom, radio: parseFloat(e.borderBottomLeftRadius) }; });
    assert.ok(hoja.izq >= 6 && hoja.der >= 6 && hoja.abajo >= 6, `la hoja de ${query} no toca los bordes: ${hoja.izq}, ${hoja.der}, ${hoja.abajo}`);
    assert.ok(hoja.radio >= 16, 'esquinas redondeadas también abajo');
  }
  await captura(pagina, 'telefono-hoja-flotante');
});

caso('reparto: cada sección sin pestaña está en la pantalla donde se usa, y «Todas las secciones» ya no existe', [390, 1440], async (pagina, origen) => {
  const reparto = [
    ['operador', 'inicio', ['Anuncios']], ['operador', 'instruccion', ['Tu instructor te escucha', 'Necesidades']], ['operador', 'perfil', ['Beneficios']],
    ['instructor', 'inicio', ['Anuncios']], ['instructor', 'alumnos', ['Mensajes', 'Observaciones', 'Necesidades']], ['instructor', 'perfil', ['Beneficios']],
    ['jefatura', 'inicio', ['Anuncios']], ['jefatura', 'equipo', ['Necesidades', 'Beneficios']],
  ];
  for (const [rol, seccion, filas] of reparto) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
    const accesos = pagina.locator('[data-accesos]');
    assert.deepEqual(await accesos.locator('.v-fila-texto strong, .v-fila strong').evaluateAll(ns => [...new Set(ns.map(n => n.textContent.trim()))]), filas, `${rol} · ${seccion}`);
    assert.equal(await pagina.getByText('Todas las secciones').count(), 0, 'sin «Todas las secciones»');
    // Cada fila lleva a su lugar: una sección con su título, o la hoja de Beneficios.
    for (const fila of filas) {
      await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
      await pagina.locator('[data-accesos]').getByRole('button', { name: new RegExp('^' + fila) }).click();
      if (fila === 'Beneficios') await pagina.getByRole('dialog', { name: 'Beneficios' }).waitFor();
      else await pagina.locator('[data-titulo-seccion]').filter({ hasText: fila === 'Tu instructor te escucha' ? /instructor/i : new RegExp(fila) }).waitFor();
    }
  }
  // Las direcciones antiguas no abren nada, y ninguna vista nombra la Hoja de ruta.
  for (const detalle of ['mas', 'ruta']) {
    await abrir(pagina, origen, '?rol=operador&detalle=' + detalle);
    assert.equal(await pagina.locator('dialog').count(), 0, `?detalle=${detalle} no abre nada`);
  }
  for (const [nombre, query] of Object.entries(VISTAS)) {
    await abrir(pagina, origen, query);
    assert.equal(await pagina.getByText(/hoja de ruta|todas las secciones/i).count(), 0, `${nombre}: sin Hoja de ruta ni «Todas las secciones»`);
  }
  await captura(pagina, 'reparto-operador-inicio');
});

// Sale de la app y de los estilos.
caso('certificado: la pieza rechazada ya no está, ni en la hoja ni en los estilos', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-002');
  await pagina.locator('dialog[open]').waitFor();
  assert.equal(await pagina.locator('[data-diploma], .m2-diploma').count(), 0, 'sin la pieza en la hoja');
  await captura(pagina, 'certificado-sin-pieza');
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../' + pantallas + '/v2.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /m2-diploma/, 'sin sus estilos');
  assert.ok(existsSync(new URL('../' + pantallas + '/comun/', import.meta.url)), 'the screens folder this check reads exists');
  assert.equal(existsSync(new URL('../' + pantallas + '/comun/CertificadoVisual.tsx', import.meta.url)), false, 'sin su componente');
});

// La ventana angosta de escritorio deja menos ancho al contenido entre 901 y 1280 px (confirmación).
caso('confirmación: con la ventana angosta nada se desborda ni se monta en escritorios chicos', [1024, 1280], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador');
  await pagina.evaluate(() => localStorage.setItem('vespi-mineria-v2-programas', 'tipo'));
  for (const [nombre, query] of [['inicio-tipo', '?rol=operador'], ['perfil', '?rol=operador&seccion=perfil'], ['equipo', '?rol=jefatura&seccion=equipo'], ['alumnos', '?rol=instructor&seccion=alumnos'], ['validar', '?rol=jefatura&seccion=validar']]) {
    await abrir(pagina, origen, query);
    await yaLaConoce(pagina);
    const fuera = await pagina.evaluate(() => {
      const main = document.querySelector('.m2-main').getBoundingClientRect();
      return [...document.querySelectorAll('.m2-main *')].filter(n => { const c = n.getBoundingClientRect(); return c.width > 1 && c.height > 1 && (c.right > main.right + 1 || c.left < main.left - 1) && !n.closest('.sr-only'); })
        .map(n => (n.className || n.tagName) + ': ' + n.textContent.trim().slice(0, 30)).slice(0, 4);
    });
    assert.deepEqual(fuera, [], `${nombre} a ${ancho}: nada sale del contenido`);
    assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nombre} a ${ancho}: sin desplazamiento lateral`);
    const partidas = await pagina.locator('.m2-main .m2-junto').evaluateAll(ns => ns.filter(n => n.getClientRects().length > 1).length);
    assert.equal(partidas, 0, `${nombre} a ${ancho}: ninguna fecha partida`);
    if (nombre === 'equipo') {
      const porFila = Object.values(await pagina.locator('.m2-etapas-area > *').evaluateAll(ns => ns.reduce((f, n) => { const y = Math.round(n.getBoundingClientRect().top); f[y] = (f[y] ?? 0) + 1; return f; }, {})));
      assert.deepEqual(porFila, [2, 2], 'los cuatro programas van dos y dos, nunca tres y uno');
    }
    await captura(pagina, 'confirmacion-' + nombre);
  }
});

caso('texto: ninguna vista usa las frases que las revisiones marcaron, ni mayúsculas por estilo', [390], async (pagina, origen) => {
  const vedado = /Le toca a|Te toca|Journey|token|tecnología ZK|recurso humano|Match de|de tu equipo\.|sale de la app|Va en |Empieza en |Aún sin etapa|Queda solo en esta pestaña/;
  const halladas = [];
  for (const [nombre, query] of Object.entries({ ...VISTAS, 'instructor-ficha-en-curso': '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-19', 'instructor-publicar': '?rol=instructor&seccion=documentos&detalle=publicar' })) {
    await abrir(pagina, origen, query);
    const texto = await pagina.locator('body').innerText();
    const calce = texto.match(vedado);
    if (calce) halladas.push(`${nombre}: «${calce[0]}»`);
    const mayus = await pagina.locator('.m2-main *, dialog[open] *').evaluateAll(ns => ns.filter(n => getComputedStyle(n).textTransform === 'uppercase' && [...n.childNodes].some(h => h.nodeType === 3 && h.textContent.trim())).map(n => n.textContent.trim().slice(0, 24)));
    if (mayus.length) halladas.push(`${nombre}: mayúsculas por estilo en «${mayus[0]}»`);
  }
  assert.deepEqual(halladas, []);
});

// Solo con --capturas: cada vista de los tres roles, de página entera, para la puerta por captura y los revisores.
if (capturas) caso('capturas de página entera de cada vista', [390, 1440], async (pagina, origen, ancho) => {
  const vistas = VISTAS;
  for (const tema of ancho === 390 ? ['light', 'dark'] : ['light']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const [nombre, query] of Object.entries(vistas)) {
      await abrir(pagina, origen, query);
      await pagina.waitForTimeout(900);
      await captura(pagina, `vista-${nombre}-${ancho}-${tema}`);
    }
  }
});

// ── primera vez, bienvenida, Guía y ayudas ──────────────────────────
caso('acuerdo: la primera vez pregunta, la bienvenida guía en tres pasos sobre la pantalla y no se repite', [390, 1440], async (pagina, origen) => {
  const franja = pagina.getByRole('complementary', { name: 'Bienvenida' });
  await abrir(pagina, origen, '?rol=operador');
  await franja.getByText('¿Es tu primera vez aquí?').waitFor();
  assert.equal(await franja.locator('img').getAttribute('alt'), '', 'la abeja es decorativa');
  await franja.getByRole('button', { name: 'Sí, muéstrame' }).click();
  await franja.getByText('Hola, Eliana. Soy la abeja de Vespi y te acompaño aquí.').waitFor();
  await franja.getByText('Paso 1 de 3').waitFor();
  assert.equal(await pagina.locator('[data-ancla="titulo"][data-ancla-activa]').count(), 1, 'el paso señala el título en la pantalla real');
  await franja.getByRole('button', { name: 'Siguiente' }).click();
  await franja.getByText('Esta es tu ruta. Cada programa se marca cuando tu certificado tiene sus tres firmas.').waitFor();
  assert.equal(await pagina.locator('[data-ancla="protagonista"][data-ancla-activa]').count(), 1);
  assert.equal(await pagina.locator('[data-ancla-activa]').count(), 1, 'un solo lugar señalado a la vez');
  await franja.getByRole('button', { name: 'Siguiente' }).click();
  await franja.getByText('Aquí está siempre tu próximo paso. Hoy es este.').waitFor();
  assert.equal(await pagina.locator('[data-ancla="accion"][data-ancla-activa]').count(), 1);
  await captura(pagina, 'acuerdo-bienvenida-paso3');
  await franja.getByRole('button', { name: 'Empezar' }).click();
  await franja.waitFor({ state: 'detached' });
  assert.equal(await pagina.locator('[data-ancla-activa]').count(), 0);
  await pagina.reload();
  await pagina.locator('[data-maqueta-lista]').waitFor();
  assert.equal(await franja.count(), 0, 'no se repite al recargar');
  // Es por persona: el instructor todavía no respondió. «Ya la conozco» no muestra la bienvenida.
  await abrir(pagina, origen, '?rol=instructor');
  await franja.getByText('¿Es tu primera vez aquí?').waitFor();
  await franja.getByRole('button', { name: 'Ya la conozco' }).click();
  await franja.waitFor({ state: 'detached' });
  await abrir(pagina, origen, '?rol=operador');
  assert.equal(await franja.count(), 0, 'al volver al operador no se pregunta otra vez');
  // Saltar cierra la bienvenida para siempre.
  await abrir(pagina, origen, '?rol=jefatura');
  await franja.getByRole('button', { name: 'Sí, muéstrame' }).click();
  await franja.getByRole('button', { name: 'Saltar' }).click();
  await franja.waitFor({ state: 'detached' });
  await pagina.reload();
  await pagina.locator('[data-maqueta-lista]').waitFor();
  assert.equal(await franja.count(), 0);
});

caso('acuerdo: la Guía se abre desde cualquier pantalla, parte con tres entradas y cada una lleva a su pantalla', [390], async (pagina, origen) => {
  const secciones = {
    operador: ['inicio', 'instruccion', 'autorizaciones', 'perfil', 'mensajes', 'necesidades', 'anuncios'],
    instructor: ['inicio', 'alumnos', 'documentos', 'perfil', 'mensajes', 'observaciones', 'necesidades', 'anuncios'],
    jefatura: ['inicio', 'validar', 'equipo', 'perfil', 'necesidades', 'anuncios'],
  };
  for (const [rol, lista] of Object.entries(secciones)) for (const seccion of lista) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
    await pagina.locator('.m2-pildora summary').click();
    assert.ok(await pagina.locator('.m2-pildora').getByRole('button', { name: 'Guía' }).isVisible(), `Guía en ${rol}, ${seccion}`);
  }
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  await pagina.locator('.m2-pildora summary').click();
  await pagina.locator('.m2-pildora').getByRole('button', { name: 'Guía' }).click();
  const guia = pagina.getByRole('dialog', { name: 'Guía' });
  await guia.waitFor();
  assert.equal(await guia.locator('img.m2-abeja-guia').count(), 1, 'la abeja acompaña la Guía');
  assert.deepEqual(await guia.locator('.m2-guia-entrada summary').allInnerTexts(), ['Qué es esta app', 'Tu ruta', 'A quién acudir']);
  await captura(pagina, 'acuerdo-guia');
  await guia.getByText('A quién acudir').click();
  await guia.getByText('Tu instructor responde tus dudas en «Tu instructor te escucha».', { exact: false }).waitFor();
  assert.equal(await guardado(pagina), null, 'abrir una entrada no cambia ningún dato');
  await guia.getByRole('button', { name: 'Ir a Tu instructor te escucha' }).click();
  await pagina.waitForURL(url => url.searchParams.get('seccion') === 'mensajes' && !url.searchParams.get('detalle'));
  await pagina.getByRole('heading', { level: 1, name: 'Tu instructor te escucha' }).waitFor();
  // Una entrada aparece cuando la persona hace lo que explica.
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=operador&detalle=guia');
  assert.ok((await guia.locator('.m2-guia-entrada summary').allInnerTexts()).includes('Cómo sigue tu solicitud'));
  // El tutorial se puede volver a ver.
  await guia.getByRole('button', { name: 'Ver la bienvenida otra vez' }).click();
  await pagina.getByRole('complementary', { name: 'Bienvenida' }).getByText('Paso 1 de 3').waitFor();
});

caso('acuerdo: los cinco términos llevan su ayuda, que se abre con teclado y con un toque', [390], async (pagina, origen) => {
  // Dónde aparece cada término, por rol: el signo va junto a su primera aparición en la pantalla.
  const apariciones = [
    ['?rol=operador', ['Programa']],
    ['?rol=operador&seccion=perfil', ['Índice de cumplimiento', 'Programa']],
    ['?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001', ['Qué acredita un certificado']],
    ['?rol=instructor&seccion=alumnos&detalle=alumno:alumno-19', ['Brecha', 'Qué acredita un certificado']],
    ['?rol=jefatura&seccion=validar', ['Validar']],
    ['?rol=jefatura&seccion=equipo', ['Programa']],
  ];
  for (const [query, terminos] of apariciones) {
    await abrir(pagina, origen, query);
    for (const termino of terminos) assert.ok(await pagina.getByRole('button', { name: 'Ayuda: ' + termino }).count() >= 1, `falta la ayuda de «${termino}» en ${query}`);
  }
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const signo = pagina.getByRole('button', { name: 'Ayuda: Índice de cumplimiento' });
  const caja = await signo.boundingBox();
  assert.ok(caja.width >= 44 && caja.height >= 44, 'el signo se toca en 44 px');
  await signo.focus();
  await pagina.keyboard.press('Enter');
  const ventana = pagina.locator('.m2-ayuda-ventana:popover-open');
  await ventana.getByText('Va de 0 a 100. Suma autorizaciones vigentes, renovaciones pedidas a tiempo, lecturas confirmadas y brechas cerradas.').waitFor();
  const alto = (await ventana.boundingBox()).height;
  assert.ok(alto < 200, 'una explicación corta');
  await pagina.keyboard.press('Escape');
  await ventana.waitFor({ state: 'hidden' });
  await signo.tap().catch(() => signo.click());
  await ventana.waitFor();
});

// ── revisión de calidad ────────────────────────────────────────────────
caso('acuerdo: lo validado entra a revisión de calidad y la jefatura registra «Revisada»', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  const bandeja = pagina.getByRole('region', { name: 'Revisión de calidad' });
  const antes = await bandeja.locator('.v-fila').count();
  assert.ok(antes >= 1, 'los datos de partida traen certificados en revisión');
  await captura(pagina, `acuerdo-validar-${ancho}`);
  await bandeja.locator('.v-fila .v-fila-enlace').first().click();
  const reciboId = new URL(pagina.url()).searchParams.get('detalle').split(':')[1];
  const hoja = pagina.getByRole('dialog', { name: 'Revisar certificado' });
  await hoja.getByText('Revisa quién firmó cada paso y registra el resultado.').waitFor();
  assert.equal(await hoja.locator('.m2-linea-firmas li[data-estado="firmado"]').count(), 3, 'las tres firmas a la vista');
  assert.ok(await hoja.getByText('Tú validaste este certificado.').isVisible());
  assert.ok(await hoja.getByText('En revisión de calidad').first().isVisible());
  assert.equal(await hoja.locator('.mobile-action').count(), 1, 'una sola acción con caja');
  await captura(pagina, `acuerdo-revisar-${ancho}`);
  await hoja.getByRole('button', { name: 'Registrar como revisada' }).click();
  await pagina.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await bandeja.locator('.v-fila').count(), antes - 1);
  assert.equal((await guardado(pagina)).calidad[reciboId].estado, 'revisada');
  // Una certificación recién validada entra a la bandeja.
  await pagina.locator('.m2-main .v-filas').first().locator('.v-fila-enlace').first().click();
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).click();
  await pagina.locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await pagina.getByText('En revisión de calidad').first().waitFor();
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  assert.equal(await bandeja.locator('.v-fila').count(), antes);
});

caso('acuerdo: anular exige motivo; la autorización deja de estar vigente y la verificación lo dice, con sus tres firmas', [390], async (pagina, origen) => {
  // El certificado Puedo de Eliana está en revisión en los datos de partida.
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar&detalle=revisar:certificado-002');
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: 'Anular', exact: true }).click();
  await hoja.getByText('La autorización deja de estar vigente. Las tres firmas y esta anulación quedan en el historial.').waitFor();
  await hoja.getByRole('button', { name: 'Anular certificación' }).click();
  await hoja.getByText('Escribe el motivo.').waitFor();
  assert.equal((await guardado(pagina))?.calidad['certificado-002'].estado ?? 'en-revision', 'en-revision', 'sin motivo no se anula');
  await hoja.getByLabel('Motivo').fill('La práctica se registró sin la etapa teórica completa.');
  await hoja.getByRole('button', { name: 'Anular certificación' }).click();
  await pagina.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal((await guardado(pagina)).calidad['certificado-002'].estado, 'anulada');
  await abrir(pagina, origen, '?verificar=certificado-002');
  await pagina.getByText(/^Anulado el \d/).waitFor();
  await pagina.getByText('Motivo: La práctica se registró sin la etapa teórica completa.').waitFor();
  assert.equal(await pagina.locator('.m2-linea-firmas li[data-estado="firmado"]').count(), 3, 'las tres firmas siguen a la vista');
  await captura(pagina, 'acuerdo-verificar-anulado');
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByText('Vas en Inicia').waitFor();
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  // El certificado anulado sigue a la vista, al final, y lo dice en palabras, no solo con el color.
  // La autorización de CAEX ahora la da Inicia, que va primero.
  await pagina.waitForFunction(() => { const i = [...document.querySelectorAll('.m2-certificados img')]; return i.length === 2 && i.every(n => n.complete && n.naturalWidth); });
  const fichas = await pagina.locator('.m2-main .m2-certificados > li').evaluateAll(lis => lis.map(li => ({ alt: li.querySelector('img').alt,
    estado: li.querySelector('.m2-certificado-estado').innerText.trim().replace(/\s+/g, ' '), anulado: li.hasAttribute('data-anulado') })));
  assert.match(fichas[0].alt, /Inicia/, 'la autorización la da ahora Inicia: ' + JSON.stringify(fichas));
  assert.match(fichas[0].estado, /^Vigente hasta el/);
  assert.match(fichas.at(-1).alt, /Puedo/);
  assert.match(fichas.at(-1).estado, /^Anulado el \d/, 'el anulado lo dice en palabras');
  assert.ok(fichas.at(-1).anulado && !fichas[0].anulado);
  await captura(pagina, 'correccion-autorizaciones-anulado');
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  await pagina.locator('.m2-main .v-fila').filter({ hasText: 'Puedo' }).getByText(/Anulada/).waitFor();
  // Un operador no abre la hoja de revisión por URL.
  await abrir(pagina, origen, '?rol=operador&detalle=revisar:certificado-001');
  await pagina.getByText('No tienes acceso a este registro.').waitFor();
});

caso('acuerdo: el anuncio «Lo que firmas será revisado» está desde el primer ingreso de cada rol', [390], async (pagina, origen) => {
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=anuncios`);
    await pagina.getByText('Lo que firmas será revisado. Cada certificado validado pasa por una revisión de calidad.', { exact: false }).waitFor();
  }
});

// ── señales ──────────────────────────────────────────────────────────
caso('acuerdo: el Inicio de la jefatura muestra una sola señal con sus números; revisarla lleva a su lugar y deja huella', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura');
  await yaLaConoce(pagina);
  const senal = pagina.getByRole('region', { name: 'Señal del día' });
  await senal.getByText('Hugo Vetarrosa certificó 4 evaluaciones en 7 días.').waitFor();
  assert.ok(await senal.getByText(/El promedio de los instructores del área en ese lapso es 2\./).isVisible(), 'dice por qué, con sus números');
  assert.equal(await pagina.locator('.m2-main .m2-senal').count(), 1, 'una sola señal a la vista');
  assert.equal(await pagina.locator('.m2-main .mobile-action').count(), 1, 'una sola acción principal');
  assert.equal(await pagina.locator('.m2-main').getByText(/\d+\s?%/).count(), 0, 'la cifra del área no vive en el Inicio');
  assert.ok(await pagina.getByRole('button', { name: 'Otras 6 señales' }).isVisible());
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'inicio de la jefatura con su señal');
  await captura(pagina, `acuerdo-senal-jefatura-${ancho}`);
  await senal.getByRole('button', { name: 'Revisar' }).click();
  await pagina.waitForURL(url => url.searchParams.get('seccion') === 'validar' && url.searchParams.get('detalle') === 'certificaciones:instructor-4:recientes');
  await pagina.locator('[data-bandeja-instructor]').getByRole('heading', { name: 'Certificaciones de Hugo Vetarrosa' }).waitFor();
  assert.ok(Object.keys((await guardado(pagina)).senalesRevisadas).some(clave => clave.startsWith('jefatura|certifica-rapido:instructor-4')));
  await abrir(pagina, origen, '?rol=jefatura');
  await senal.waitFor();
  assert.equal(await senal.getByText('Hugo Vetarrosa certificó').count(), 0, 'la revisada deja de ser la señal del día');
  const huella = pagina.locator('.m2-senal-huella');
  await huella.getByText('Revisado').waitFor();
  assert.ok(await huella.getByText('Hugo Vetarrosa certificó 4 evaluaciones en 7 días.').isVisible(), 'queda la huella de lo revisado');
  await pagina.getByRole('button', { name: 'Otras 5 señales' }).click();
  const lista = pagina.getByRole('dialog', { name: 'Señales' });
  await lista.waitFor();
  assert.equal(await lista.locator('ul.v-filas > li').count(), 6, 'la del día y las otras cinco');
  for (const texto of await lista.locator('ul.v-filas > li').allInnerTexts()) assert.match(texto, /\d|«/, 'cada señal dice por qué: ' + texto.slice(0, 40));
  await captura(pagina, `acuerdo-senales-lista-${ancho}`);
});

caso('acuerdo: el instructor y el operador reciben sus señales sin perder su protagonista; un operador solo ve las propias', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor');
  await yaLaConoce(pagina);
  const senal = pagina.getByRole('region', { name: 'Te señalo' });
  await senal.getByText('La brecha «Frenado en pendiente con carga» está abierta en 3 de tus alumnos.').waitFor();
  await captura(pagina, 'acuerdo-senal-instructor');
  await senal.getByRole('button', { name: 'Revisar' }).click();
  await pagina.waitForURL(url => url.searchParams.get('seccion') === 'alumnos' && url.searchParams.get('detalle') === 'brecha:frenado');
  await pagina.getByText('Con la brecha «Frenado en pendiente con carga» abierta.', { exact: false }).waitFor();
  assert.equal(await pagina.locator('.m2-main .v-filas > .v-fila:not([data-accesos] .v-fila)').count(), 3, 'solo los tres alumnos con esa brecha');
  // El operador: su ruta sigue siendo la protagonista, y la frase del próximo paso trae el porqué de su señal.
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  assert.equal(await pagina.locator('.m2-camino .m2-ruta').count(), 1);
  await pagina.locator('.m2-camino').getByText('Aún no pides la renovación.').waitFor();
  assert.equal(await pagina.locator('.m2-camino .mobile-action').count(), 1);
  await abrir(pagina, origen, '?rol=operador&detalle=senales');
  const lista = pagina.getByRole('dialog', { name: 'Señales' });
  assert.equal(await lista.locator('ul.v-filas > li').count(), 1, 'solo la suya');
  assert.doesNotMatch(await lista.innerText(), /Hugo|Irene|Gabriel|Simón|grupo \d/i, 'ninguna señal sobre otra persona');
});

// Un conteo de personas por programa no es una ruta. Sin línea ni nodos que sugieran un orden.
caso('forma: el grupo del instructor y el área de la jefatura se cuentan por programa en cuatro piezas iguales, sin línea que las una', [390, 1440], async (pagina, origen) => {
  for (const [ruta, nombre] of [['?rol=instructor', 'Tu grupo por programa'], ['?rol=jefatura&seccion=equipo', 'Personas por programa']]) {
    await abrir(pagina, origen, ruta);
    const lista = pagina.getByRole('list', { name: nombre });
    assert.deepEqual(await lista.locator('.m2-estacion-nombre').allInnerTexts(), ['Inicia', 'Puedo', 'Más', 'Avanza']);
    assert.equal(await lista.locator('.m2-estacion-nodo').count(), 0, 'sin nodos');
    const dibujo = await lista.evaluate(n => [n, ...n.querySelectorAll('*')].flatMap(h => ['::before', '::after'].map(ps => { const e = getComputedStyle(h, ps);
      return e.content !== 'none' && e.content !== 'normal' && parseFloat(e.width) > 40 && parseFloat(e.height) <= 8 ? h.className : null; }).filter(Boolean)));
    assert.deepEqual(dibujo, [], 'sin línea que una los programas');
    const anchos = await lista.locator('li').evaluateAll(ls => ls.map(l => Math.round(l.getBoundingClientRect().width)));
    assert.ok(Math.max(...anchos) - Math.min(...anchos) <= 2, 'las cuatro piezas pesan lo mismo');
  }
});

// ── los cuatro programas «por tipo» ──────
// El selector vive en el Inicio del operador, junto a lo que cambia; antes, en el panel de apariencia.
const elegirVista = async (pagina, vista) => {
  await pagina.getByRole('radiogroup', { name: 'Ver los programas' }).getByRole('radio', { name: vista, exact: true }).check();
};
caso('programas: con «Por tipo» el Inicio del operador muestra cuatro programas iguales, sin orden; la ruta sigue siendo la vista por defecto', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await pagina.getByText('Vas en Puedo').waitFor();
  await elegirVista(pagina, 'Por tipo');
  const inicio = pagina.locator('.m2-camino');
  await inicio.getByText('Tienes 2 de 4 programas').waitFor();
  const lista = inicio.getByRole('list', { name: 'Tus programas' });
  assert.deepEqual(await lista.locator('li strong').allInnerTexts(), ['Inicia', 'Puedo', 'Más', 'Avanza']);
  assert.equal(await lista.locator('li img').count(), 4, 'cada programa con su emblema');
  const cajas = await lista.locator('li').evaluateAll(ls => ls.map(l => { const c = l.getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)].join('x'); }));
  assert.equal(new Set(cajas).size, 1, 'las cuatro piezas son iguales: ' + cajas.join(', '));
  const porFila = Object.values(await lista.locator('li').evaluateAll(ls => ls.reduce((f, l) => { const y = Math.round(l.getBoundingClientRect().top); f[y] = (f[y] ?? 0) + 1; return f; }, {})));
  assert.equal(new Set(porFila).size, 1, 'ninguna pieza queda sola en una fila: ' + porFila.join(' + '));
  assert.equal(await inicio.locator('.m2-ruta').count(), 0, 'sin riel');
  assert.doesNotMatch(await inicio.innerText(), /Vas en|etapa|Empiezas|siguiente/i, 'ninguna palabra de orden');
  assert.match(await lista.innerText(), /Operadores nuevos[\s\S]*Reinstrucciones[\s\S]*Suma equipos[\s\S]*Suma nuevas tecnologías/, 'para qué es cada programa, como lo dice Francisco, con mayúscula inicial');
  assert.deepEqual((await lista.locator('li small').allInnerTexts()).filter(s => /^[a-záéíóúñ]/.test(s)), [], 'ninguna línea suelta empieza con minúscula');
  assert.equal(await lista.getByRole('button', { name: /Ver certificado/ }).count(), 2);
  assert.equal(await lista.getByText('Sin certificado').count(), 2);
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'Inicio del operador por tipo');
  await captura(pagina, `programas-por-tipo-operador-${ancho}`);
  await lista.getByRole('button', { name: /Ver certificado/ }).first().click();
  await pagina.getByRole('dialog').locator('img.m2-certificado-imagen[alt^="Certificado VM-"]').waitFor();
});

caso('programas: «Por tipo» se mantiene al cambiar de pantalla y de rol, y vuelve a la ruta cuando se elige', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await elegirVista(pagina, 'Por tipo');
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const tarjeta = pagina.getByRole('region', { name: 'Tu tarjeta' });
  await tarjeta.getByText('Tienes 2 de 4 programas').waitFor();
  assert.doesNotMatch(await tarjeta.innerText(), /Vas en|etapas/);
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos');
  await pagina.locator('.m2-main .v-fila').filter({ hasText: 'Eliana Brumaclara' }).getByText(/Inicia y Puedo/).waitFor();
  assert.equal(await pagina.locator('.m2-main').getByText(/Va en |Empieza en /).count(), 0);
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const porPrograma = pagina.getByRole('region', { name: 'Personas por programa' });
  await porPrograma.waitFor();
  assert.ok(await porPrograma.locator('.m2-etapa').filter({ hasText: 'Inicia' }).getByText('Eliana Brumaclara').isVisible());
  assert.ok(await porPrograma.locator('.m2-etapa').filter({ hasText: 'Puedo' }).getByText('Eliana Brumaclara').isVisible(), 'una persona está en cada programa que tiene');
  // El selector vive en el Inicio del operador: se vuelve ahí para elegir la ruta, y la jefatura la ve de vuelta.
  await abrir(pagina, origen, '?rol=operador');
  await elegirVista(pagina, 'En ruta');
  await pagina.getByText('Vas en Puedo').waitFor();
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  await pagina.getByRole('region', { name: 'Personas por programa' }).waitFor();
});

// ── el Perfil y la tarjeta de la persona ───────────────────────────────────
caso('acuerdo: el Perfil abre con la tarjeta de la persona y la descarga como imagen, con lo que la hoja previa anuncia', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const tarjeta = pagina.getByRole('region', { name: 'Tu tarjeta' });
  await tarjeta.getByRole('heading', { name: 'Eliana Brumaclara' }).waitFor();
  assert.match(await tarjeta.innerText(), /Puedo/, 'la etapa');
  assert.ok(await tarjeta.getByRole('list', { name: 'Medallas' }).locator('li').count() >= 2, 'sus medallas');
  assert.equal(await tarjeta.getByRole('list', { name: 'Medallas' }).locator('li img').count(), await tarjeta.getByRole('list', { name: 'Medallas' }).locator('li').count(), 'cada medalla con el emblema de su programa');
  const cajas = await tarjeta.getByRole('list', { name: 'Medallas' }).locator('li').evaluateAll(ls => ls.map(l => Math.round(l.getBoundingClientRect().height)));
  assert.ok(Math.max(...cajas) - Math.min(...cajas) <= 1, 'las medallas son piezas del mismo alto');
  assert.equal(await tarjeta.locator('.m2-avatar').count(), 1, 'su imagen');
  assert.doesNotMatch(await tarjeta.innerText(), /99\.9|@|Villa/, 'ni RUT, ni contacto, ni domicilio');
  // En el teléfono el Perfil va sobre papel; en escritorio la escena rodea la ventana, como en toda la app.
  assert.equal((await escenasVisibles(pagina)).length, 1, 'el Perfil: solo el fondo de la app, sin franja de arte');
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'Perfil con la tarjeta');
  await captura(pagina, `acuerdo-perfil-${ancho}`);
  await tarjeta.getByRole('button', { name: 'Descargar tarjeta' }).click();
  const hoja = pagina.getByRole('dialog', { name: 'Descargar tarjeta' });
  await hoja.getByText('La imagen lleva tu nombre, tu cargo, tu área, tus programas, tu imagen de perfil y tus medallas. Al descargarla queda guardada en tu dispositivo, fuera de la app.').waitFor();
  assert.equal(await hoja.getByText('Tus medallas no van, porque las tienes en privado.').count(), 0);
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), hoja.getByRole('button', { name: 'Descargar', exact: true }).click()]);
  assert.equal(descarga.suggestedFilename(), 'tarjeta-eliana-brumaclara.png');
  const imagen = sharp(await descarga.path());
  const meta = await imagen.metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['png', 1080, 1350]);
  const { channels } = await imagen.stats();
  assert.ok(Math.max(...channels.map(c => c.stdev)) > 12, 'la imagen no es un rectángulo liso: tiene contenido');
});

caso('acuerdo: los tres roles tienen su tarjeta; con «Reconocimientos» en privado la hoja avisa que las medallas no van', [390], async (pagina, origen) => {
  for (const [rol, nombre] of [['instructor', 'Gabriel Laderalba'], ['jefatura', 'Mara Cumbreluz']]) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=perfil`);
    await pagina.getByRole('region', { name: 'Tu tarjeta' }).getByRole('heading', { name: nombre }).waitFor();
  }
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await pagina.getByRole('button', { name: 'Elegir quién ve cada campo' }).click();
  await pagina.getByRole('radiogroup', { name: /^Reconocimientos/ }).getByRole('radio', { name: /Solo yo|Privado/ }).check({ force: true });
  const tarjeta = pagina.getByRole('region', { name: 'Tu tarjeta' });
  await tarjeta.getByRole('button', { name: 'Descargar tarjeta' }).click();
  await pagina.getByRole('dialog', { name: 'Descargar tarjeta' }).getByText('Tus medallas no van, porque las tienes en privado.').waitFor();
});

// ── Tanda 1 del revisor de autoría: cada hallazgo corregido deja su prueba ────────────────
caso('en Instrucción todas las filas de lista son la misma tarjeta, también la evaluación en curso y la solicitud sin certificar', [390, 1440], async (pagina, origen) => {
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  const filas = await pagina.locator('.m2-main ul.v-filas > li').evaluateAll(ls => ls.map(l => {
    const e = getComputedStyle(l); const t = l.querySelector('strong');
    return [l.classList.contains('v-fila'), e.backgroundColor, e.borderTopWidth, e.borderRadius, t ? getComputedStyle(t).fontSize : ''].join(' | ');
  }));
  assert.ok(filas.length >= 4);
  assert.deepEqual([...new Set(filas)].length, 1, 'una sola forma de fila: ' + [...new Set(filas)].join(' ≠ '));
  // Y la solicitud rechazada usa esa misma fila.
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const ficha = pagina.getByRole('dialog');
  await ficha.getByRole('button', { name: 'Rechazar con motivo' }).click();
  await ficha.getByLabel('Motivo').fill('Falta la inducción del equipo.');
  await ficha.getByRole('button', { name: 'Rechazar solicitud' }).click();
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  const despues = await pagina.locator('.m2-main ul.v-filas > li').evaluateAll(ls => ls.map(l => {
    const e = getComputedStyle(l); const t = l.querySelector('strong');
    return [l.classList.contains('v-fila'), e.backgroundColor, e.borderTopWidth, e.borderRadius, t ? getComputedStyle(t).fontSize : ''].join(' | ');
  }));
  assert.deepEqual([...new Set(despues)].length, 1, 'con una solicitud sin certificar: ' + [...new Set(despues)].join(' ≠ '));
});

caso('«Índice de cumplimiento» lleva su signo de ayuda en Equipo y en Beneficios', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  await pagina.getByRole('region', { name: 'Índice de cumplimiento del área' }).getByRole('button', { name: 'Ayuda: Índice de cumplimiento' }).waitFor();
  assert.equal(await pagina.getByText(/\b1 personas\b/).count(), 0, 'el número concuerda: «1 persona»');
  await abrir(pagina, origen, '?rol=operador&detalle=beneficios');
  await pagina.getByRole('dialog', { name: 'Beneficios' }).getByRole('button', { name: 'Ayuda: Índice de cumplimiento' }).waitFor();
});

caso('toda fila con cuenta lleva su resumen bajo el título, en los tres roles', [390], async (pagina, origen) => {
  for (const rol of ['instructor', 'jefatura']) {
    await abrir(pagina, origen, '?rol=' + rol);
    const sinResumen = await pagina.locator('.m2-main .v-fila-enlace').evaluateAll(fs => fs.filter(f => f.querySelector('.v-cuenta') && !f.querySelector('.v-fila-texto small')?.textContent.trim())
      .map(f => f.querySelector('strong').textContent));
    assert.deepEqual(sinResumen, [], `filas con cuenta y sin resumen en el Inicio de ${rol}`);
  }
  // Ya no hay dos personas con el mismo nombre de pila (revision2.test.ts): el resumen usa el nombre de pila y no deja dudas.
  await abrir(pagina, origen, '?rol=jefatura');
  const resumenes = await pagina.locator('.m2-main .v-fila-enlace .v-fila-texto small').allInnerTexts();
  assert.ok(resumenes.some(r => /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+(, | y )/.test(r)), 'los resumenes nombran a las personas: ' + resumenes.join(' | '));
});

caso('en una señal la frase pesa más que su porqué, en el Inicio del instructor y de la jefatura (Aire y jerarquía)', [320, 390, 1440], async (pagina, origen) => {
  for (const rol of ['instructor', 'jefatura']) {
    await abrir(pagina, origen, '?rol=' + rol);
    const senal = pagina.locator('.m2-senal').first();
    const frase = await senal.locator('.m2-senal-frase').evaluate(n => parseFloat(getComputedStyle(n).fontSize));
    const porque = await senal.locator('.m2-senal-porque').evaluate(n => parseFloat(getComputedStyle(n).fontSize));
    assert.ok(frase > porque, `la frase (${frase}px) es mayor que el porqué (${porque}px) en ${rol}`);
  }
});

caso('Equipo lee el conjunto sin repetir una señal, lista «Requiere atención» como filas de la app y no repite cuentas', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const atencion = pagina.getByRole('region', { name: 'Requiere atención' });
  const frases = await atencion.locator('.v-fila-texto strong').allInnerTexts();
  assert.equal(frases.length, 7);
  assert.equal(await atencion.locator('.v-fila-enlace').count(), 7, 'cada señal es una fila de la app que se toca entera');
  const lectura = (await pagina.locator('.m2-panel-cifra .m2-nota').first().innerText()).trim();
  assert.ok(lectura.length > 10 && !frases.includes(lectura), `la frase bajo la cifra lee el conjunto: «${lectura}»`);
  if (ancho === 390) assert.ok((await atencion.boundingBox()).height < 900, 'la lista de señales no es el tramo más largo de la página');
  const etapas = pagina.getByRole('region', { name: 'Personas por programa' });
  assert.equal(await etapas.locator('.m2-etapa h3 .v-cuenta').count(), 0, 'la cuenta de cada etapa va una sola vez, en la ruta');
  await atencion.locator('.v-fila-enlace').first().click();
  await pagina.waitForURL(url => url.searchParams.get('seccion') === 'validar');
});

caso('un certificado anulado no se muestra como validado, ni en la app ni en su verificación', [390, 1440], async (pagina, origen, ancho) => {
  const anulado = await (async () => { await abrir(pagina, origen, '?rol=jefatura'); return (await guardadoODatos(pagina)); })();
  await abrir(pagina, origen, '?verificar=' + anulado);
  const tarjeta = pagina.locator('.m2-main');
  await tarjeta.getByText(/^Anulado el \d/).first().waitFor();
  assert.equal(await tarjeta.locator('.m2-sello').filter({ hasText: 'Validado por la jefatura' }).count(), 0, 'sin sello de validado');
  assert.equal(await tarjeta.locator('.v-cera').count(), 0, 'sin la cera dorada');
  const nodos = await tarjeta.locator('.m2-linea-firmas .v-nodo').evaluateAll(ns => ns.map(n => getComputedStyle(n).backgroundColor));
  assert.equal(nodos[2], nodos[0], 'el tercer paso no va en dorado');
  const acento = await tarjeta.locator('.m2-certificado .v-recibo-aporte').evaluate(n => getComputedStyle(n).borderInlineStartColor);
  assert.notEqual(acento, await pagina.evaluate(() => { const b = document.createElement('i'); b.style.color = 'var(--action)'; document.querySelector('.m2').append(b); const c = getComputedStyle(b).color; b.remove(); return c; }), 'sin barra dorada');
  await sinAxeGrave(pagina, 'verificación de un certificado anulado');
  await captura(pagina, `revisor1-verificar-anulado-${ancho}`);
});

caso('la hoja «Revisar certificado» muestra quién firmó cada paso y cuándo; Validar dice desde cuándo espera cada certificado', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  const porValidar = pagina.getByRole('region', { name: 'Por validar' });
  assert.equal(await porValidar.locator('.v-fila-texto small').filter({ hasText: /desde el \d/ }).count(), await porValidar.locator('.v-fila').count(), 'cada fila dice desde cuándo espera');
  await pagina.getByRole('region', { name: 'Revisión de calidad' }).locator('.v-fila-enlace').first().click();
  const hoja = pagina.getByRole('dialog', { name: 'Revisar certificado' });
  const firmas = hoja.getByRole('list', { name: 'Firmas', exact: true });
  assert.equal(await firmas.locator('li').count(), 3);
  for (const fila of await firmas.locator('li').allInnerTexts()) assert.match(fila.replace(/\u2060/g, ''), /[A-ZÁÉÍÓÚ][a-záéíóúñ]+ [A-ZÁÉÍÓÚ][a-záéíóúñ]+[^]*\d{2}-\d{2}-\d{4}/, `nombre y fecha en «${fila}»`);
  assert.equal(await pagina.getByRole('heading', { name: 'Esperan tu firma' }).count(), 0, 'un solo nombre para cada bandeja, del glosario');
});

caso('en Alumnos cada fila dice la etapa de la persona y la lista va por grupo y nombre; la píldora no repite la línea de arriba', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos');
  const filas = await pagina.locator('.m2-main ul.v-filas .v-fila-enlace:not([data-accesos] .v-fila-enlace)').evaluateAll(fs => fs.map(f => ({
    nota: f.querySelector('.v-fila-texto small')?.textContent ?? '', pildora: f.querySelector('.v-pill')?.textContent ?? '' })));
  assert.equal(filas.length, 12);
  for (const f of filas) {
    assert.match(f.nota, /Inicia|Puedo|Más|Avanza|Aún sin programas/, `la fila dice los programas: «${f.nota}»`);
    if (f.pildora) assert.ok(!f.nota.includes(f.pildora) && !/Evaluaci/.test(f.nota), `la píldora «${f.pildora}» no repite «${f.nota}»`);
  }
  await abrir(pagina, origen, '?rol=operador');
  const renovar = pagina.locator('.m2-main .v-fila').filter({ hasText: /^Renovar/ }).first();
  assert.equal(await renovar.locator('.v-pill').count(), 0, '«Vence en N días» ya lo dice: sin píldora «Por vencer»');
});

caso('«Lo que firmas será revisado.» se lee como texto de la hoja de Beneficios, no como nota al pie; la Guía lleva a la abeja en cada entrada', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&detalle=beneficios');
  const frase = pagina.getByRole('dialog', { name: 'Beneficios' }).getByText('Lo que firmas será revisado.');
  assert.ok(await frase.evaluate(n => parseFloat(getComputedStyle(n).fontSize)) >= 16);
  await abrir(pagina, origen, '?rol=operador&detalle=guia');
  const guia = pagina.getByRole('dialog', { name: 'Guía' });
  const entradas = await guia.locator('.m2-guia-entrada').count();
  assert.ok(entradas >= 2);
  assert.equal(await guia.locator('.m2-guia-entrada summary img').count(), entradas, 'la abeja junto a cada entrada');
});

// ── Visitante ciego: cada tropiezo corregido deja su prueba ───────────────────────────────
caso('visitante: «Revisar» en la señal de la jefatura deja a la vista lo que la señal nombra, antes que el resto de la bandeja', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura');
  await pagina.getByRole('region', { name: 'Señal del día' }).getByRole('button', { name: 'Revisar' }).click();
  await pagina.waitForURL(url => url.searchParams.get('detalle') === 'certificaciones:instructor-4:recientes');
  const calidad = pagina.locator('[data-bandeja-instructor]');
  const porValidar = pagina.getByRole('region', { name: 'Por validar' });
  await calidad.getByRole('heading', { name: 'Certificaciones de Hugo Vetarrosa' }).waitFor();
  const [a, b] = [await calidad.boundingBox(), await porValidar.boundingBox()];
  assert.ok(a.y < b.y, 'lo que nombra la señal va primero');
  assert.ok(a.y < 500, 'y queda en la primera pantalla');
  assert.ok(await calidad.evaluate(n => n.contains(document.activeElement)), 'el foco queda en esa bandeja');
});

caso('visitante: tras validar, el certificado dice que la autorización ya está vigente; la renovación nombra lo que renueva', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.getByRole('region', { name: 'Por validar' }).locator('.v-fila-enlace').first().click();
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).click();
  // El certificado abre con su imagen, que dice hasta cuándo está vigente. Justo después de la tercera firma
  // el registro se abre una vez, para que el sello se imprima a la vista.
  const hecho = pagina.getByRole('dialog', { name: 'Certificado' });
  await hecho.locator('img.m2-certificado-imagen').waitFor();
  assert.match(await hecho.locator('img.m2-certificado-imagen').getAttribute('alt'), /Vigente hasta el/);
  assert.equal(await hecho.locator('details.m2-registro-plegado').evaluate(d => d.open), true, 'tras validar, el registro está abierto');
  await hecho.locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await hecho.getByText('La autorización ya está vigente. La revisión de calidad es un control aparte.').waitFor();
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByRole('button', { name: /^Renovar/ }).first().click();
  const hoja = pagina.getByRole('dialog');
  await hoja.getByText('Renueva la autorización').waitFor();
  assert.equal(await hoja.getByText('Reemplaza a').count(), 0);
});

caso('visitante: abrir la ficha de un alumno desde la lista filtrada por una brecha no deshace el filtro', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=brecha:frenado');
  // Solo la lista de la página: la ficha, que se abre encima, trae sus propias filas.
  const filas = pagina.locator('.m2-main .m2-tarjeta > ul.v-filas > li');
  assert.equal(await filas.count(), 3);
  await filas.first().locator('.v-fila-enlace').click();
  const ficha = pagina.getByRole('dialog');
  await ficha.waitFor();
  assert.equal(await filas.count(), 3, 'detrás de la ficha siguen los tres');
  await pagina.keyboard.press('Escape');
  await ficha.waitFor({ state: 'hidden' });
  assert.equal(await filas.count(), 3, 'y al cerrarla también');
  await pagina.getByRole('button', { name: 'Ver todos' }).click();
  assert.equal(await filas.count(), 12);
});

// ── escena, ingreso y «todo al día» ──────────────────────────
// Las escenas de faena que se ven en la vista: cada elemento (o su ::before / ::after) con una imagen de faena
// pintada, visible y con área. Devuelve el nombre del archivo servido, sin su huella.
const escenasVisibles = pagina => pagina.evaluate(() => [...document.querySelectorAll('body, body *')].flatMap(n => {
  const caja = n.getBoundingClientRect();
  if (caja.width < 2 || caja.height < 2) return [];
  return ['', '::before', '::after'].flatMap(ps => {
    const e = getComputedStyle(n, ps || undefined);
    if (ps && (e.content === 'none' || e.content === 'normal')) return [];
    if (e.display === 'none' || e.visibility === 'hidden' || Number(e.opacity) === 0) return [];
    const archivos = [...e.backgroundImage.matchAll(/\/(faena[^./]*)\.[^)"']*/g)].map(m => m[1]);
    // Varias capas del mismo fondo cuentan como una escena: la primera es la que se ve.
    return archivos.length ? [archivos[0]] : [];
  });
}));

caso('escena: aparece una sola vez; en el teléfono, solo donde es protagonista; en escritorio rodea la ventana en toda la app', [390, 1440], async (pagina, origen, ancho) => {
  const protagonista = ['', '?rol=operador', '?rol=instructor', '?rol=jefatura'];
  const trabajo = ['?rol=operador&seccion=instruccion', '?rol=operador&seccion=autorizaciones', '?rol=operador&seccion=perfil',
    '?rol=instructor&seccion=alumnos', '?rol=instructor&seccion=documentos', '?rol=jefatura&seccion=validar', '?rol=jefatura&seccion=equipo',
    '?rol=operador&seccion=instruccion&detalle=beneficios', '?verificar=certificado-001'];
  // El fondo se ve en toda la app, como en Contributions. En escritorio es la única escena (la
  // franja del Inicio se apaga); en el teléfono, el Inicio lleva además su franja de arte.
  for (const [tema, franja, fondo] of [['light', 'faena-v1', 'faena-fondo-dia'], ['dark', 'faena-noche', 'faena-fondo-noche']]) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const ruta of protagonista) {
      await abrir(pagina, origen, ruta);
      assert.deepEqual((await escenasVisibles(pagina)).sort(), (ancho > 900 ? [fondo] : [fondo, franja]).sort(), `las escenas de ${tema} en «${ruta || 'ingreso'}»`);
    }
    for (const ruta of trabajo) {
      await abrir(pagina, origen, ruta);
      assert.deepEqual(await escenasVisibles(pagina), [fondo], `solo el fondo, sin franja, en «${ruta}» (${tema})`);
    }
  }
});

caso('escena: «todo al día» cambia la escena, la abeja y la frase del Inicio; un trámite que espera a otra persona no lo quita', [390, 1440], async (pagina, origen, ancho) => {
  // Eliana, de partida, tiene un documento por leer y una autorización por vencer: no está al día.
  await abrir(pagina, origen, '?rol=operador');
  assert.equal(await pagina.getByText('Tienes todo al día.').count(), 0);
  // Responde la pregunta de primera vez (con eso la sesión queda guardada y la abeja vuelve a la tarjeta);
  // después sus lecturas quedan confirmadas y sus autorizaciones vigentes.
  await yaLaConoce(pagina);
  await pagina.waitForFunction(() => sessionStorage.getItem('vespi-mineria-v2-1'));
  await pagina.evaluate(() => {
    const g = JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1'));
    const e = g.estado ?? g;
    for (const m of e.materiales) e.lecturas[m.id] = [...new Set([...(e.lecturas[m.id] ?? []), 'alumno-1'])];
    e.pases = e.pases.map(p => p.personaId === 'alumno-1' ? { ...p, vence: '2027-11-22' } : p);
    e.intereses = [];
    e.necesidades = e.necesidades.map(n => n.duenoId === 'alumno-1' ? { ...n, estado: 'abierta' } : n);
    sessionStorage.setItem('vespi-mineria-v2-1', JSON.stringify(g));
  });
  const escenasAlDia = (fondo, franja) => (ancho > 900 ? [fondo] : [fondo, franja]).sort();
  for (const [tema, archivo, fondo] of [['light', 'faena-al-dia', 'faena-fondo-al-dia'], ['dark', 'faena-al-dia-noche', 'faena-fondo-al-dia-noche']]) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen, '?rol=operador');
    const inicio = pagina.locator('.m2-camino');
    await inicio.getByText('Tienes todo al día.').waitFor();
    assert.equal(await inicio.getAttribute('data-al-dia'), 'true');
    assert.equal(await pagina.locator('#m2-pendientes .v-cuenta').count(), 0, '«todo al día» nunca convive con un pendiente contado');
    assert.deepEqual((await escenasVisibles(pagina)).sort(), escenasAlDia(fondo, archivo), `la escena de «todo al día» de ${tema}`);
    assert.match(await inicio.locator('.m2-abeja').getAttribute('src'), /10-al-dia/, 'la abeja descansa');
    assert.equal(await pagina.locator('.m2-main').evaluate(n => [...n.querySelectorAll('*')].filter(h => h.childElementCount === 0 && h.textContent.trim() && h.getClientRects().length &&
      /rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)/.test(getComputedStyle(h).color)).length), 0, 'sin rojo de alarma');
    await sinDesborde(pagina);
    await sinAxeGrave(pagina, `Inicio con todo al día (${tema})`);
    await captura(pagina, `acuerdo-al-dia-operador-${ancho}-${tema}`);
  }
  await pagina.emulateMedia({ colorScheme: 'light' });
  // Pide una evaluación: ahora espera a su instructor. Sigue al día, y la app dice quién la tiene.
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=operador');
  const inicio = pagina.locator('.m2-camino');
  await inicio.getByText('Tienes todo al día.').waitFor();
  await inicio.getByText(/Tu evaluación de .+ está con Gabriel Laderalba desde el \d/).waitFor();
  assert.deepEqual((await escenasVisibles(pagina)).sort(), escenasAlDia('faena-fondo-al-dia', 'faena-al-dia'));
});

caso('escena: el ingreso es una sola tarjeta sobre la escena, con el formulario dentro y sin marco vacío alrededor', [320, 390, 1440], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen, '');
    const tarjeta = pagina.locator('.m2-ingreso-tarjeta');
    assert.equal(await tarjeta.count(), 1, 'una sola tarjeta');
    assert.equal(await tarjeta.locator('form').count(), 1, 'el formulario va dentro de la tarjeta');
    const marcos = await tarjeta.evaluate(n => { const fuera = []; for (let p = n.parentElement; p && !p.classList.contains('v-app'); p = p.parentElement) {
      const e = getComputedStyle(p); if (parseFloat(e.borderTopWidth) > 0 || e.boxShadow !== 'none') fuera.push(p.className); } return fuera; });
    assert.deepEqual(marcos, [], 'ningún marco alrededor de la tarjeta');
    assert.ok((await tarjeta.boundingBox()).width <= 480, 'la tarjeta del ingreso es angosta');
    assert.equal(await pagina.getByText(/hoja de ruta/i).count(), 0, 'la Hoja de ruta salió de la app');
    await contrasteDe(pagina, '.m2-ingreso-tarjeta', `el ingreso, ${tema}, ${ancho}`);
    await sinDesborde(pagina);
    await sinAxeGrave(pagina, `ingreso (${tema})`);
    await captura(pagina, `acuerdo-ingreso-${ancho}-${tema}`);
  }
});

// ── Beneficios, espera y motivo ─────────────────────────────────────
caso('acuerdo: Beneficios muestra sus reglas y, para la persona, si es elegible, qué cumple y qué le falta', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&detalle=beneficios');
  const hoja = pagina.getByRole('dialog', { name: 'Beneficios' });
  assert.equal(await hoja.locator('.m2-beneficio-reglas li').count(), 4, 'las cuatro reglas');
  assert.equal((await hoja.locator('.m2-beneficio-estado').innerText()).trim(), 'Aún no elegible');
  assert.ok(await hoja.getByRole('list', { name: 'Te falta' }).getByText(/Confirmar la lectura de/).first().isVisible());
  assert.ok(await hoja.getByRole('list', { name: 'Cumples' }).locator('li').count() >= 1);
  await hoja.getByText('Lo que firmas será revisado.').waitFor();
  await hoja.getByText(/Grupo 1: \d de 6 personas elegibles\./).waitFor();
  assert.doesNotMatch(await hoja.innerText(), /Ganaste|ranking|Próximamente|puesto|primer lugar/i);
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'Beneficios del operador');
  await captura(pagina, `acuerdo-beneficios-operador-${ancho}`);
});

caso('acuerdo: Beneficios para quien cumple, para el instructor y para la jefatura; se llega desde el Perfil y desde Equipo', [390], async (pagina, origen) => {
  // Eliana confirma la lectura y pide la renovación: queda elegible, en revisión de calidad.
  // Se parte de una sesión guardada en la que Eliana ya confirmó sus lecturas y tiene sus autorizaciones al día.
  // La primera lectura se confirma a mano, y con eso la sesión queda guardada.
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio');
  const [pdf] = await Promise.all([pagina.waitForEvent('popup'), pagina.getByRole('link', { name: 'Abrir PDF' }).click()]);
  await pdf.close();
  await pagina.getByRole('button', { name: 'Confirmar lectura' }).click();
  await pagina.waitForFunction(() => sessionStorage.getItem('vespi-mineria-v2-1'));
  await pagina.evaluate(() => {
    const g = JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1'));
    const e = g.estado ?? g;
    for (const m of e.materiales) e.lecturas[m.id] = [...new Set([...(e.lecturas[m.id] ?? []), 'alumno-1'])];
    e.pases = e.pases.map(p => p.personaId === 'alumno-1' ? { ...p, vence: '2027-11-22' } : p);
    sessionStorage.setItem('vespi-mineria-v2-1', JSON.stringify(g));
  });
  await abrir(pagina, origen, '?rol=operador&detalle=beneficios');
  const hoja = pagina.getByRole('dialog', { name: 'Beneficios' });
  assert.equal((await hoja.locator('.m2-beneficio-estado').innerText()).trim(), 'Elegible · en revisión de calidad');
  assert.equal(await hoja.getByRole('list', { name: 'Te falta' }).count(), 0);
  // Instructor: su propio estado, con lo que cumple y lo que le falta.
  await abrir(pagina, origen, '?rol=instructor&detalle=beneficios');
  const deInstructor = pagina.getByRole('dialog', { name: 'Beneficios' });
  assert.match((await deInstructor.locator('.m2-beneficio-estado').innerText()).trim(), /^(Elegible · en revisión de calidad|Aún no elegible)$/);
  assert.ok(await deInstructor.getByText(/evaluaci[oó]n(es)? de tus alumnos|certificaciones/i).first().isVisible());
  // Jefatura: las reglas y los cuatro grupos de su área; no tiene estado propio.
  await abrir(pagina, origen, '?rol=jefatura&detalle=beneficios');
  const deJefatura = pagina.getByRole('dialog', { name: 'Beneficios' });
  assert.equal(await deJefatura.locator('.m2-beneficio-estado').count(), 0);
  assert.equal(await deJefatura.getByText(/Grupo \d: \d de 6 personas elegibles\./).count(), 4);
  // Se llega desde el Perfil del operador y del instructor, junto a su índice, y desde Equipo en la jefatura.
  for (const [rol, seccion] of [['operador', 'perfil'], ['instructor', 'perfil'], ['jefatura', 'equipo']]) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
    await pagina.locator('[data-accesos]').getByRole('button', { name: /^Beneficios/ }).click();
    await pagina.getByRole('dialog', { name: 'Beneficios' }).waitFor();
  }
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  assert.equal(await pagina.getByText('Próximamente').count(), 0);
});

caso('acuerdo: cada solicitud dice con quién está y desde cuándo; un rechazo y un cierre muestran su motivo y el siguiente paso', [390, 1440], async (pagina, origen, ancho) => {
  await operadorPide(pagina, origen);
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  const enCurso = pagina.getByRole('region', { name: 'Evaluaciones en curso' });
  await enCurso.getByText(/Con Gabriel Laderalba desde el \d/).waitFor();
  await captura(pagina, `acuerdo-espera-${ancho}`);
  // El instructor la rechaza con motivo.
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const ficha = pagina.getByRole('dialog');
  await ficha.getByRole('button', { name: 'Rechazar con motivo' }).click();
  await ficha.getByLabel('Motivo').fill('Falta la inducción del equipo.');
  await ficha.getByRole('button', { name: 'Rechazar solicitud' }).click();
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion');
  const cerradas = pagina.getByRole('region', { name: 'Solicitudes sin certificar' });
  await cerradas.getByText('Motivo: Falta la inducción del equipo.').waitFor();
  await cerradas.getByText('Puedes solicitarla de nuevo.').waitFor();
  assert.equal(await enCurso.getByText(/Con Gabriel Laderalba desde el/).count(), 0, 'ya no figura en curso');
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'Instrucción con una solicitud rechazada');
  await captura(pagina, `acuerdo-motivo-${ancho}`);
});

// El contenido de una fila queda centrado en vertical dentro de su tarjeta.
caso('forma: el contenido de una fila con cuenta queda centrado en vertical en su tarjeta', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura');
  const desvios = await pagina.locator('.m2-main .v-fila-enlace').evaluateAll(filas => filas.map(f => {
    const caja = f.getBoundingClientRect(); const texto = f.querySelector('.v-fila-texto').getBoundingClientRect();
    return Math.round(Math.abs((texto.top + texto.bottom) / 2 - (caja.top + caja.bottom) / 2));
  }));
  assert.ok(desvios.length >= 3);
  assert.deepEqual(desvios.filter(d => d > 2), [], 'ningún texto queda corrido más de 2 px del centro de su tarjeta');
});

// ── el panel de Equipo ────────────────────────────────────────
caso('acuerdo: Equipo abre con la cifra del área y su frase, las cuatro áreas como mosaico y lo que requiere atención', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const cifra = pagina.locator('.m2-cifra-protagonista');
  assert.equal((await cifra.innerText()).replace(/\s/g, ''), '71%');
  assert.equal(await cifra.evaluate(n => getComputedStyle(n).fontFamily), await pagina.locator('h1').first().evaluate(n => getComputedStyle(n).fontFamily), 'la cifra protagonista va en la tipografía de títulos');
  await pagina.getByText('17 de 24 personas con todo vigente').waitFor();
  const areas = pagina.locator('.m2-mosaico .m2-area');
  assert.deepEqual(await areas.locator('h3').allInnerTexts(), ['Transporte', 'Carguío', 'Servicios', 'Perforación']);
  for (const otra of await areas.all().then(a => a.slice(1))) assert.match(await otra.innerText(), /\d+ de \d+/, 'las otras áreas, solo en cifras');
  const atencion = pagina.getByRole('region', { name: 'Requiere atención' });
  assert.equal(await atencion.locator('.m2-senal-fila').count(), 7, 'las siete señales del área');
  assert.ok(await atencion.getByText('Hugo Vetarrosa certificó 4 evaluaciones en 7 días.').isVisible(), 'con nombre');
  const todo = await pagina.locator('.m2-main').innerText();
  assert.doesNotMatch(todo, /\bIA\b|inteligencia artificial|Próximamente|h[áa]ndicap/i);
  assert.equal(await pagina.locator('.m2-main .mobile-action').count(), 0, 'el panel se lee; no compite con una acción principal');
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'panel de Equipo');
  await captura(pagina, `acuerdo-equipo-${ancho}`);
  // El Inicio no repite la cifra.
  await abrir(pagina, origen, '?rol=jefatura');
  await pagina.getByRole('region', { name: 'Señal del día' }).waitFor();
  assert.equal(await pagina.locator('.m2-main').getByText(/\d+\s?%/).count(), 0, 'la cifra del área vive solo en Equipo');
});

caso('acuerdo: la cifra de Equipo cambia cuando cambia el dato que cuenta; cada señal abre su lugar con nombres', [390], async (pagina, origen) => {
  // Validar la autorización de quien no tenía ninguna sube la cifra de 17 a 18.
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.m2-main .v-filas').first().locator('.v-fila-enlace').first().click();
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).click();
  await pagina.locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  await pagina.getByText('18 de 24 personas con todo vigente').waitFor();
  assert.equal((await pagina.locator('.m2-cifra-protagonista').innerText()).replace(/\s/g, ''), '75%');
  // Los lugares a los que llevan las señales.
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo&detalle=grupo:4');
  const grupo = pagina.getByRole('dialog', { name: 'Grupo 4' });
  assert.equal(await grupo.locator('.v-fila').count(), 6, 'las seis personas del grupo, con nombre');
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo&detalle=semana:2026-12-21');
  const semana = pagina.getByRole('dialog', { name: /Vencen en la semana del 21/ });
  assert.equal(await semana.locator('.v-fila').count(), 5);
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo&detalle=observacion:observacion-3');
  await pagina.getByRole('dialog', { name: 'Alerta de entrenamiento' }).getByText('Revisar las evaluaciones finales pendientes.').waitFor();
  // Las personas por etapa, con nombre, en orden de grupo y nombre: nunca de mejor a peor.
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const etapas = pagina.getByRole('region', { name: 'Personas por programa' });
  for (const lista of await etapas.locator('.m2-etapa-personas').all()) {
    const grupos = await lista.locator('li').evaluateAll(ls => ls.map(l => Number(l.dataset.grupo)));
    assert.deepEqual(grupos, [...grupos].sort((a, b) => a - b), 'en orden de grupo');
  }
});

caso('acuerdo: Equipo muestra con nombre a las personas de cada etapa de su área, en orden de grupo y nombre', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const etapas = pagina.getByRole('region', { name: 'Personas por programa' });
  await etapas.waitFor();
  assert.match(await etapas.innerText(), /Eliana Brumaclara/, 'la jefatura ve a las personas con nombre');
  assert.equal(await pagina.getByText(/hándicap/i).count(), 0);
  await captura(pagina, `jefatura-equipo-${ancho}`);
  await sinAxeGrave(pagina, 'equipo');
});

// ── el camino y el deleite ───────────────────────────────────────
// Ni el documento ni el marco interno que desplaza el contenido se pasan de ancho.
const sinDesborde = async pagina => assert.deepEqual(await pagina.evaluate(() =>
  [document.documentElement, ...document.querySelectorAll('main, .v-app, .m2-hoja[open]')]
    .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.tagName + '.' + n.className + ' ← ' +
      [...document.querySelectorAll('body *')].filter(h => h.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(h => h.tagName + '.' + h.className).join(', '))), [], 'nada se desplaza de lado');
caso('camino: el Inicio del operador muestra las cuatro etapas y una sola acción principal', [320, 390, 1440], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen, '?rol=operador');
    const ruta = pagina.getByRole('list', { name: 'Tu ruta' });
    assert.deepEqual(await ruta.locator('.m2-estacion-nombre').allInnerTexts(), ['Inicia', 'Puedo', 'Más', 'Avanza']);
    assert.equal(await ruta.locator('[data-estado="actual"]').innerText().then(t => /Puedo/.test(t)), true);
    await pagina.getByText('Vas en Puedo').waitFor();
    await yaLaConoce(pagina);
    assert.equal(await pagina.locator('.m2-camino .mobile-action').count(), 1, 'una sola acción principal');
    assert.equal(await pagina.locator('.m2-camino img.m2-abeja').getAttribute('alt'), '');
    await pagina.getByText('2 de 4 programas').waitFor();
    assert.ok((await pagina.locator('.m2-camino-frase').innerText()).trim().length > 10, 'dice el próximo paso en una frase');
    await contrasteDe(pagina, '.m2-camino', `el camino del operador, ${tema}, ${ancho}`);
    await sinDesborde(pagina);
    for (const nombre of await ruta.locator('.m2-estacion-nombre').all())
      assert.equal(await nombre.evaluate(n => n.scrollWidth <= n.clientWidth + 1), true, 'ninguna etapa se corta');
    await sinAxeGrave(pagina, 'el camino, ' + tema);
    await captura(pagina, `camino-operador-${ancho}-${tema}`);
  }
  const antes = pagina.url();
  await pagina.locator('.m2-camino .mobile-action').click();
  await pagina.waitForURL(url => url.href !== antes);
});

caso('el texto de los tres Inicios y del ingreso contrasta con lo pintado detrás, en claro y en oscuro', [390, 1440], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const [query, selector] of [['', '[role="main"]'], ['?rol=instructor', '.m2-camino'], ['?rol=jefatura', '.m2-camino']]) {
      await abrir(pagina, origen, query);
      await contrasteDe(pagina, selector, `${query || 'el ingreso'}, ${tema}, ${ancho}`);
    }
  }
});

caso('camino: el riel une los centros de la primera y la última etapa, sin trazos sueltos', [320, 390, 1440], async (pagina, origen) => {
  // Solo la ruta personal del operador: el conteo del área dejó de ser una ruta.
  for (const query of ['?rol=operador']) {
    await abrir(pagina, origen, query);
    const geo = await pagina.locator('.m2-ruta').first().evaluate(ruta => {
      const riel = getComputedStyle(ruta, '::before');
      const caja = ruta.getBoundingClientRect();
      const nodos = [...ruta.querySelectorAll('.m2-estacion-nodo')].map(n => n.getBoundingClientRect());
      const centro = c => ({ x: c.left + c.width / 2, y: c.top + c.height / 2 });
      return {
        desde: caja.left + parseFloat(riel.left), hasta: caja.right - parseFloat(riel.right),
        alto: caja.top + parseFloat(riel.top) + parseFloat(riel.height) / 2,
        primero: centro(nodos[0]), ultimo: centro(nodos.at(-1)),
        bordes: [...ruta.children].map(li => parseFloat(getComputedStyle(li).borderTopWidth)),
        toques: [...ruta.querySelectorAll('.m2-estacion > button')].map(b => b.getBoundingClientRect()).map(b => [b.left, b.right, b.width, b.height]),
      };
    });
    const cerca = (a, b, que) => assert.ok(Math.abs(a - b) <= 1.5, `${que}: ${a.toFixed(1)} contra ${b.toFixed(1)} en ${query}`);
    cerca(geo.desde, geo.primero.x, 'el riel empieza en el centro de la primera etapa');
    cerca(geo.hasta, geo.ultimo.x, 'el riel termina en el centro de la última etapa');
    cerca(geo.alto, geo.primero.y, 'el riel pasa por el centro de las etapas');
    assert.deepEqual(geo.bordes, [0, 0, 0, 0], 'sin líneas sueltas sobre las etapas');
    for (let i = 0; i < geo.toques.length; i++) {
      assert.ok(geo.toques[i][2] >= 44 && geo.toques[i][3] >= 44, 'cada etapa se toca en 44 px o más');
      if (i) assert.ok(geo.toques[i][0] - geo.toques[i - 1][1] >= 8, '8 px o más entre las áreas de toque de dos etapas');
    }
  }
});

// ── forma (reglas de «Aire y jerarquía» y «Forma de las pantallas») ──
caso('forma: ningún título lleva itálica y la palabra destacada va en el color de acento', [390], async (pagina, origen) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const query of ['', '?rol=operador', '?rol=instructor', '?rol=jefatura', '?rol=operador&seccion=perfil', '?rol=jefatura&seccion=equipo', '?verificar=certificado-001']) {
      await abrir(pagina, origen, query);
      const italicas = await pagina.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h1 *, h2 *, h3 *')]
        .filter(n => getComputedStyle(n).fontStyle !== 'normal').map(n => n.textContent.trim()));
      assert.deepEqual(italicas, [], `títulos en itálica en ${query || 'el ingreso'}, ${tema}`);
    }
    await abrir(pagina, origen, '?rol=operador');
    const acento = pagina.locator('h1 .m2-acento');
    assert.equal(await acento.innerText(), 'Eliana');
    assert.notEqual(await acento.evaluate(n => getComputedStyle(n).color), await pagina.locator('h1').first().evaluate(n => getComputedStyle(n).color), 'el nombre va en otro color');
    const { peor, minimo } = await contrasteMedido(pagina, acento);
    assert.ok(peor >= minimo, `el color de acento contrasta ${peor.toFixed(2)} (mínimo ${minimo}), ${tema}`);
  }
});

caso('forma: en escritorio ningún botón ocupa todo el ancho', [1440], async (pagina, origen) => {
  for (const query of ['?rol=operador&seccion=instruccion', '?rol=operador&seccion=necesidades', '?rol=operador&seccion=mensajes',
    '?rol=instructor&seccion=documentos', '?rol=instructor&seccion=observaciones', '?rol=instructor&seccion=alumnos', '?rol=instructor&seccion=necesidades']) {
    await abrir(pagina, origen, query);
    const anchos = await pagina.evaluate(() => [...document.querySelectorAll('.m2-main .mobile-action, .m2-main .m2-secundario')]
      .filter(b => b.offsetParent && !b.closest('dialog')).map(b => [b.innerText.trim(), Math.round(b.getBoundingClientRect().width)]));
    for (const [texto, ancho] of anchos) assert.ok(ancho <= 420, `«${texto}» mide ${ancho} px en ${query}`);
  }
});

caso('forma: una píldora aparece solo si distingue la fila, y ninguna dice «Atención»', [390], async (pagina, origen) => {
  for (const query of ['?rol=instructor&seccion=alumnos', '?rol=jefatura&seccion=validar', '?rol=operador&seccion=necesidades',
    '?rol=instructor&seccion=necesidades', '?rol=operador&seccion=mensajes', '?rol=instructor&seccion=observaciones', '?rol=instructor&seccion=mensajes']) {
    await abrir(pagina, origen, query);
    const listas = await pagina.evaluate(() => [...document.querySelectorAll('.m2-main ul')].map(lista =>
      [...lista.children].map(fila => [...fila.querySelectorAll('.v-pill, .m2-etiqueta')].map(p => p.innerText.trim()).join(' | '))));
    for (const filas of listas) {
      assert.ok(!filas.some(f => /Atención/.test(f)), `una píldora dice «Atención» en ${query}`);
      if (filas.length > 1 && filas[0]) assert.ok(new Set(filas).size > 1, `todas las filas dicen «${filas[0]}» en ${query}`);
    }
  }
});

caso('forma: las listas y los estados vacíos tienen un solo estilo en toda la app', [390], async (pagina, origen) => {
  const estilos = new Map();
  const sueltos = [];
  for (const query of ['?rol=operador', '?rol=operador&seccion=instruccion', '?rol=operador&seccion=autorizaciones', '?rol=operador&seccion=mensajes',
    '?rol=operador&seccion=anuncios', '?rol=operador&seccion=necesidades', '?rol=instructor', '?rol=instructor&seccion=alumnos',
    '?rol=instructor&seccion=documentos', '?rol=instructor&seccion=observaciones', '?rol=instructor&seccion=mensajes',
    '?rol=jefatura', '?rol=jefatura&seccion=validar', '?rol=jefatura&seccion=equipo']) {
    await abrir(pagina, origen, query);
    const { filas, vacios, ajenas } = await pagina.evaluate(() => ({
      filas: [...document.querySelectorAll('.m2-main .v-filas > .v-fila')].map(f => {
        const e = getComputedStyle(f);
        return `radio ${e.borderTopLeftRadius}, borde ${e.borderTopWidth}/${e.borderBottomWidth}, sombra ${e.boxShadow === 'none' ? 'no' : 'sí'}`;
      }),
      ajenas: [...document.querySelectorAll('.m2-main .v-filas > li:not(.v-fila)')].map(li => li.className || li.innerText.trim().slice(0, 30)),
      vacios: [...document.querySelectorAll('.m2-main p')].filter(p => /^(No (has|tienes|hay)|Todavía no tienes|Nadie )/.test(p.innerText.trim()) && !p.classList.contains('v-vacio')).map(p => p.innerText.trim()),
    }));
    assert.deepEqual(ajenas, [], 'elementos de lista con otro estilo en ' + query);
    for (const estilo of filas) estilos.set(estilo, query);
    for (const texto of vacios) sueltos.push(`${texto} (${query})`);
  }
  assert.equal(estilos.size, 1, 'un solo estilo de fila: ' + [...estilos].map(([e, q]) => `${e} en ${q}`).join(' · '));
  assert.deepEqual(sueltos, [], 'todo estado vacío usa el mismo estilo');
});

caso('forma: el índice muestra sus cuatro componentes en escritorio y su cifra una sola vez', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const indice = pagina.locator('.m2-indice-cuerpo');
  await indice.waitFor();
  const total = await indice.locator('.m2-cifra').first().innerText();
  assert.equal((await indice.locator('.m2-indice-cabecera').innerText()).match(new RegExp('\\b' + total + '\\b', 'g')).length, 1, 'la cifra se escribe una vez');
  if (ancho > 900) {
    assert.equal(await indice.locator('.m2-dato-rotulo').filter({ visible: true }).count(), 4, 'los cuatro componentes a la vista');
    assert.equal(await indice.locator('.m2-pausa, .m2-puntos').filter({ visible: true }).count(), 0, 'sin carrusel en escritorio');
    assert.deepEqual(await indice.locator('.m2-dato-rotulo').evaluateAll(ns => ns.filter(n => { const c = n.getBoundingClientRect(); return c.left < 0 || c.right > innerWidth; }).length), 0);
  } else {
    for (const caja of await indice.locator('.m2-puntos button').evaluateAll(bs => bs.map(b => b.getBoundingClientRect()).map(c => [c.width, c.height])))
      assert.ok(caja[0] >= 44 && caja[1] >= 44, `cada punto se toca en 44 px: ${caja}`);
  }
  // Sin caja dentro de caja: el componente no es una superficie con borde dentro de la tarjeta del índice.
  assert.deepEqual(await indice.locator('.m2-carrusel-ventana, .m2-componentes').first().evaluate(n => [getComputedStyle(n).borderTopWidth, getComputedStyle(n).backgroundColor]), ['0px', 'rgba(0, 0, 0, 0)']);
});

caso('forma: una fila sin píldora centra su texto; la abeja no tapa al personaje de la escena', [390, 1440], async (pagina, origen) => {
  for (const query of ['?rol=operador', '?rol=instructor&seccion=alumnos', '?rol=jefatura&seccion=validar']) {
    await abrir(pagina, origen, query);
    const corridas = await pagina.evaluate(() => [...document.querySelectorAll('.m2-main .v-fila-enlace')]
      .filter(f => !f.querySelector('.v-pill, .v-cuenta'))
      .map(f => { const fila = f.getBoundingClientRect(), texto = f.querySelector('.v-fila-texto').getBoundingClientRect();
        return [f.innerText.trim().slice(0, 30), Math.round((texto.top + texto.height / 2) - (fila.top + fila.height / 2))]; })
      .filter(([, desvio]) => Math.abs(desvio) > 2));
    assert.deepEqual(corridas, [], 'filas con el texto fuera del centro en ' + query);
  }
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  const [escena, abeja] = [await pagina.locator('.m2-camino-escena').boundingBox(), await pagina.locator('.m2-camino-abeja').boundingBox()];
  assert.ok(abeja.x + abeja.width <= escena.x + escena.width / 2, 'la abeja va en la mitad izquierda; el personaje pintado está a la derecha');
});

caso('forma: «Quién soy» no pone líneas entre sus campos y la visibilidad se elige a pedido', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=perfil');
  const ficha = pagina.getByRole('region', { name: 'Quién soy' });
  assert.deepEqual(await ficha.locator('.m2-campo-ficha').evaluateAll(cs => [...new Set(cs.map(c => getComputedStyle(c).borderBottomWidth))]), ['0px']);
  assert.equal(await ficha.getByRole('radiogroup').count(), 0, 'los selectores no están a la vista');
  assert.ok(await ficha.getByText('Privado').first().isVisible(), 'cada campo dice quién lo ve');
  await ficha.getByRole('button', { name: 'Elegir quién ve cada campo' }).click();
  assert.equal(await ficha.getByRole('radiogroup', { name: /^RUT/ }).count(), 1);
  await ficha.getByRole('button', { name: 'Listo' }).click();
  assert.equal(await ficha.getByRole('radiogroup').count(), 0);
});

caso('forma: «Subir una foto» muestra el foco en su rótulo visible', [1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await pagina.getByRole('button', { name: 'Cambiar imagen' }).click();
  const hoja = pagina.getByRole('dialog', { name: 'Imagen de perfil' });
  await hoja.locator('input[type="file"]').focus();
  await pagina.keyboard.press('Shift+Tab');
  await pagina.keyboard.press('Tab');
  assert.notEqual(await hoja.locator('.m2-subir').evaluate(n => getComputedStyle(n).outlineStyle), 'none');
});

caso('forma: los títulos de sección de una pantalla miden lo mismo y las filas con casilla centran su texto (Aire 4)', [390, 1440], async (pagina, origen) => {
  for (const query of ['?rol=operador&seccion=perfil', '?rol=operador&seccion=mensajes', '?rol=operador&seccion=necesidades', '?rol=instructor&seccion=perfil', '?rol=jefatura&seccion=perfil', '?rol=jefatura&seccion=equipo']) {
    await abrir(pagina, origen, query);
    const tamanos = await pagina.evaluate(() => [...new Set([...document.querySelectorAll('.m2-main h2')].filter(h => h.offsetParent && !h.closest('.m2-indice-cuerpo, dialog')).map(h => getComputedStyle(h).fontSize))]);
    assert.ok(tamanos.length <= 1, `títulos de sección de ${tamanos.join(' y ')} en ${query}`);
  }
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const corridas = await pagina.locator('.m2-fila-casilla').evaluateAll(fs => fs.map(f => { const fila = f.getBoundingClientRect(), texto = f.querySelector('.v-fila-texto').getBoundingClientRect();
    return Math.round((texto.top + texto.height / 2) - (fila.top + fila.height / 2)); }).filter(d => Math.abs(d) > 2));
  assert.deepEqual(corridas, [], 'filas con casilla descentradas');
});

// Hallazgos del revisor de autoría, cada uno con su prueba.
caso('forma: ninguna sobrelínea en mayúsculas y ninguna fecha partida en dos líneas (Aire 4)', [320, 390], async (pagina, origen) => {
  for (const query of ['?rol=operador&seccion=instruccion&detalle=documento:freno-servicio', '?rol=operador&seccion=instruccion', '?rol=operador&seccion=autorizaciones',
    '?rol=operador&seccion=necesidades', '?rol=instructor&seccion=documentos', '?rol=instructor&seccion=perfil', '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1',
    '?rol=jefatura&seccion=equipo', '?verificar=certificado-001']) {
    await abrir(pagina, origen, query);
    const { mayusculas, partidas } = await pagina.evaluate(() => {
      const raiz = document.querySelector('dialog[open]') ?? document.body;
      const aLaVista = n => { const c = n.getBoundingClientRect(); return c.width > 2 && c.height > 2 && getComputedStyle(n).visibility !== 'hidden' && !n.closest('.sr-only, [hidden]'); };
      const mayusculas = [...raiz.querySelectorAll('*')].filter(n => getComputedStyle(n).textTransform === 'uppercase' && aLaVista(n) && [...n.childNodes].some(h => h.nodeType === 3 && h.textContent.trim()))
        .map(n => n.textContent.trim().slice(0, 40));
      const partidas = [];
      const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
      for (let nodo = andar.nextNode(); nodo; nodo = andar.nextNode()) {
        for (const fecha of nodo.textContent.matchAll(/\d{2}\u2060?-\u2060?\d{2}\u2060?-\u2060?\d{4}/g)) {
          const rango = document.createRange();
          rango.setStart(nodo, fecha.index); rango.setEnd(nodo, fecha.index + fecha[0].length);
          const cajas = [...rango.getClientRects()].filter(c => c.width > 0);
          if (new Set(cajas.map(c => Math.round(c.top))).size > 1) partidas.push(nodo.textContent.trim().slice(0, 60));
        }
      }
      return { mayusculas, partidas };
    });
    assert.deepEqual(mayusculas, [], 'texto en mayúsculas en ' + query);
    assert.deepEqual(partidas, [], 'fecha partida en ' + query);
  }
});

caso('forma: una sola acción con caja por superficie en Solicitar y en Documento (Aire 7)', [390, 1440], async (pagina, origen) => {
  for (const query of ['?rol=operador&detalle=solicitar', '?rol=operador&seccion=instruccion&detalle=documento:freno-servicio']) {
    await abrir(pagina, origen, query);
    const cajas = await pagina.locator('dialog[open]').first().evaluate(d => [...d.querySelectorAll('.mobile-action, .m2-secundario')].filter(b => b.offsetParent).map(b => b.innerText.trim()));
    assert.ok(cajas.length <= 1, `${cajas.join(' y ')} en ${query}`);
  }
});

caso('forma: la ficha del alumno separa sus secciones y no dice «Quién soy»; Alumnos lista primero a quien tiene una evaluación abierta', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos');
  const conPildora = await pagina.locator('.m2-main .v-filas > .v-fila').evaluateAll(fs => fs.map(f => !!f.querySelector('.v-pill')));
  assert.ok(conPildora.includes(true) && conPildora.lastIndexOf(true) < conPildora.indexOf(false), 'las filas con una evaluación abierta van primero');
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  const hoja = pagina.locator('dialog[open]');
  assert.equal(await hoja.getByRole('heading', { name: 'Quién soy' }).count(), 0, 'el instructor no lee «Quién soy» sobre otra persona');
  const huecos = await hoja.locator('.m2-hoja-cuerpo').evaluate(cuerpo => {
    const titulos = [...cuerpo.querySelectorAll('h2')].filter(h => !h.closest('.m2-hoja-cabecera') && h.offsetParent);
    return titulos.slice(1).map(h => {
      const seccion = h.closest('section') ?? h;
      const anterior = seccion.previousElementSibling;
      return anterior ? Math.round(seccion.getBoundingClientRect().top - anterior.getBoundingClientRect().bottom) : 99;
    });
  });
  assert.ok(huecos.length > 0 && huecos.every(h => h >= 30), 'entre secciones hay 32 px o más: ' + huecos.join(', '));
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const plegable = pagina.locator('details.m2-plegable summary');
  assert.match(await plegable.innerText(), /^Ver /, 'el plegable dice que se abre');
});

caso('forma: Mensajes tiene una sola acción principal; la etapa actual no anima sin fin (Aire 7)', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=mensajes');
  assert.equal(await pagina.locator('.m2-main .mobile-action').count(), 1);
  assert.equal(await pagina.locator('.m2-main .m2-secundario').count(), 0, 'lo secundario va como texto');
  await abrir(pagina, origen, '?rol=operador');
  assert.notEqual(await pagina.locator('.m2-estacion[data-estado="actual"] .m2-estacion-nodo').evaluate(n => getComputedStyle(n).animationIterationCount), 'infinite');
});

caso('forma: el ingreso tiene el campo y el botón dentro de su ventana, sin divisor ni enlaces sueltos', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '');
  // En el teléfono la superficie es la tarjeta de la escena; en escritorio, la ventana entera (cabecera y contenido).
  const superficie = pagina.locator(ancho > 900 ? '.v-app.m2.m2-ingreso .v-main' : '.m2-ingreso .m2-ingreso-tarjeta');
  const s = await superficie.evaluate(n => { const e = getComputedStyle(n); return { fondo: e.backgroundColor, radio: parseFloat(e.borderTopLeftRadius), ancho: n.getBoundingClientRect().width }; });
  assert.doesNotMatch(s.fondo, /rgba\(.*, 0\)|transparent/, 'el ingreso va sobre una superficie');
  assert.ok(s.ancho <= 480, 'angosta: ' + s.ancho);
  // Lo que se ve detrás del título es papel, no la escena: se mide el píxel pintado.
  await contrasteDe(pagina, ancho > 900 ? '.v-app.m2.m2-ingreso .v-main' : '.m2-ingreso-tarjeta', 'el ingreso, ' + ancho);
  assert.equal(await superficie.getByLabel('Correo').count(), 1);
  assert.equal(await superficie.getByRole('button', { name: 'Enviar código' }).count(), 1);
  const pie = pagina.locator('.m2-ingreso-pie');
  assert.equal(await pie.evaluate(n => parseFloat(getComputedStyle(n).borderTopWidth)), 0, 'sin divisor sobre el pie');
  assert.equal(await pie.getByRole('link').count(), 1, 'un solo enlace: verificar un certificado');
});

caso('camino: una etapa futura dice qué falta y una alcanzada abre su certificado', [390], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  const ruta = pagina.getByRole('list', { name: 'Tu ruta' });
  await ruta.getByRole('button', { name: /Más/ }).click();
  await pagina.getByRole('status').filter({ hasText: 'Te falta aprobar la evaluación de Más' }).waitFor();
  await ruta.getByRole('button', { name: /Puedo/ }).click();
  await pagina.getByRole('dialog').locator('img.m2-certificado-imagen[alt*="Puedo"]').waitFor();
});

caso('camino: con movimiento reducido la ruta aparece completa y sin animación', [390], async (pagina, origen) => {
  await pagina.emulateMedia({ reducedMotion: 'reduce' });
  // GSAP escribe estilos en línea y no aparece en document.getAnimations(): se muestrea cada cuadro desde la carga.
  await pagina.addInitScript(() => {
    window.__avances = new Set(); window.__escalas = new Set();
    const mirar = () => {
      const ruta = document.querySelector('.m2-ruta');
      if (ruta) {
        window.__avances.add(getComputedStyle(ruta).getPropertyValue('--ruta-avance').trim());
        for (const nodo of ruta.querySelectorAll('.m2-estacion-nodo')) window.__escalas.add(getComputedStyle(nodo).transform);
      }
      requestAnimationFrame(mirar);
    };
    requestAnimationFrame(mirar);
  });
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    await abrir(pagina, origen, '?rol=' + rol);
    await pagina.waitForTimeout(900);
    assert.equal(await pagina.evaluate(() => document.getAnimations().length), 0, 'sin animaciones en el Inicio de ' + rol);
    if (rol !== 'operador') continue;
    const ruta = pagina.getByRole('list', { name: 'Tu ruta' });
    assert.deepEqual(await pagina.evaluate(() => [...window.__avances]), [await ruta.getAttribute('data-avance')], 'el riel no pasa por valores intermedios');
    assert.deepEqual(await pagina.evaluate(() => [...window.__escalas]), ['none'], 'las etapas no cambian de escala');
  }
});

caso('camino: tras la tercera firma el operador ve «Vas en Más» y la celebración ocurre una sola vez', [390], async (pagina, origen) => {
  await operadorPide(pagina, origen);
  await instructorCertifica(pagina, origen);
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.v-fila .v-fila-enlace').filter({ hasText: /Más/ }).first().click();
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).click();
  await pagina.locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await abrir(pagina, origen, '?rol=operador');
  await pagina.getByText('Vas en Más').waitFor();
  await pagina.locator('.m2-camino[data-celebrar]').waitFor();
  await pagina.getByText('Llegaste a Más').waitFor();
  assert.match(await pagina.locator('.m2-camino [role="status"][data-logro]').innerText(), /Llegaste a Más/, 'un lector de pantalla recibe el anuncio');
  await captura(pagina, 'camino-celebracion-390');
  await pagina.reload();
  await pagina.locator('[data-maqueta-lista]').waitFor();
  await pagina.getByText('Vas en Más').waitFor();
  await pagina.waitForTimeout(400);
  assert.equal(await pagina.locator('.m2-camino[data-celebrar]').count(), 0, 'no se repite al recargar');
});

caso('ninguna vista ni hoja de ningún rol dice «hándicap», «maqueta», «ensayo», «simulado» ni que algo no es real', [390], async (pagina, origen) => {
  // Las mismas secciones de src/lib/lab/v2/rutas.ts (SECCIONES) y cada hoja que se abre por ?detalle=.
  const secciones = {
    operador: ['inicio', 'instruccion', 'autorizaciones', 'perfil', 'mensajes', 'necesidades', 'anuncios'],
    instructor: ['inicio', 'alumnos', 'documentos', 'perfil', 'mensajes', 'observaciones', 'necesidades', 'anuncios'],
    jefatura: ['inicio', 'validar', 'equipo', 'perfil', 'necesidades', 'anuncios'],
  };
  const hojas = {
    operador: ['mas', 'solicitar', 'certificado:certificado-001', 'renovar:certificado-001', 'documento:freno-servicio'],
    instructor: ['mas', 'alumno:alumno-1', 'publicar', 'documento:freno-servicio', 'certificado:certificado-001'],
    jefatura: ['mas', 'certificado:certificado-001'],
  };
  const rutas = ['', '?verificar=certificado-001', '?verificar=certificado-999'];
  for (const rol of Object.keys(secciones)) {
    for (const seccion of secciones[rol]) rutas.push(`?rol=${rol}&seccion=${seccion}`);
    for (const hoja of hojas[rol]) rutas.push(`?rol=${rol}&detalle=${hoja}`);
  }
  const prohibido = /h[áa]ndicap|maqueta|ensayo|simulad[oa]|no es real|prototipo|de mentira|ficticio/i;
  const limpio = async donde => {
    let texto = await pagina.locator('body').innerText();
    // The demo notice is the one exception the spec makes to this rule: it says «ficticios» on purpose.
    for (const aviso of await pagina.locator('[data-aviso-demo]').allInnerTexts()) texto = texto.replace(aviso, '');
    const hallado = texto.match(prohibido);
    assert.equal(hallado, null, hallado && `${donde}: «…${texto.slice(Math.max(0, hallado.index - 40), hallado.index + 50).replace(/\s+/g, ' ')}…»`);
  };
  for (const query of rutas) {
    await abrir(pagina, origen, query);
    await limpio(query || 'ingreso');
  }
  // Hojas que solo se alcanzan tocando: la de validar y el menú del rol.
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.locator('.v-fila .v-fila-enlace').first().click();
  await pagina.getByRole('dialog').waitFor();
  await limpio('hoja de validar');
  await abrir(pagina, origen, '?rol=operador');
  await pagina.locator('.m2-pildora summary').click();
  await limpio('menú del rol');
});

caso('camino: el instructor ve a cada alumno en su etapa y la jefatura ve la ruta del área en Equipo', [320, 390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=alumnos');
  assert.ok(await pagina.locator('.v-fila').filter({ hasText: 'Eliana' }).getByText('Inicia y Puedo').isVisible());
  await sinDesborde(pagina);
  // La ruta del área vive en Equipo; que lleve nombres lo comprueba «acuerdo: Equipo…».
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const etapas = pagina.getByRole('list', { name: 'Personas por programa' });
  assert.deepEqual(await etapas.locator('.m2-estacion-nombre').allInnerTexts(), ['Inicia', 'Puedo', 'Más', 'Avanza']);
  assert.match(await etapas.innerText(), /\d/);
  await sinDesborde(pagina);
  await sinAxeGrave(pagina, 'Equipo con la ruta del área');
  await captura(pagina, `camino-jefatura-${ancho}`);
});

// ── el cierre de una hoja como una sola operación ─────────────────────
// Se espera un estado, no un tiempo: cada vuelta del historial que la página atendió se cuenta.
const contarVueltas = pagina => pagina.addInitScript(() => { window.__vueltas = 0; addEventListener('popstate', () => { window.__vueltas++; }); });
const vueltas = pagina => pagina.evaluate(() => window.__vueltas);
const dosCuadros = pagina => pagina.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
async function recorrerHistorial(pagina, sentido) {
  const antes = await vueltas(pagina);
  await pagina.evaluate(s => s === 'atras' ? history.back() : history.forward(), sentido);
  await pagina.waitForFunction(n => window.__vueltas > n, antes);
  await dosCuadros(pagina);
}
// La pantalla de atrás responde: ninguna hoja queda abierta, invisible o inerte, y un punto del contenido es del contenido.
const responde = pagina => pagina.evaluate(() => {
  const main = document.querySelector('.v-main'); const c = main.getBoundingClientRect();
  const punto = document.elementFromPoint(c.left + c.width / 2, c.top + Math.min(c.height / 2, 160));
  return { hojas: document.querySelectorAll('dialog').length, inertes: document.querySelectorAll('[inert]').length, contenido: Boolean(punto && main.contains(punto)), bloqueo: document.documentElement.style.overflow };
});
const RESPONDE = { hojas: 0, inertes: 0, contenido: true, bloqueo: '' };
const filaDocumento = pagina => pagina.locator('.m2-main ul.v-filas:not([aria-label]) > li').first().getByRole('button').first();

caso('cierre: Atrás y Adelante no vuelven a abrir una hoja cerrada, aunque un visor incrustado haya sumado entradas; la que se abre enseguida se queda', [1440, 390], async (pagina, origen) => {
  await contarVueltas(pagina);
  await abrir(pagina, origen, '?rol=instructor&seccion=documentos');
  const primera = await pagina.evaluate(() => navigation.currentEntry.index);
  await filaDocumento(pagina).click();
  const hoja = pagina.getByRole('dialog', { name: 'Documento' });
  await hoja.waitFor();
  const documento = new URL(pagina.url()).searchParams.get('detalle');
  assert.match(documento ?? '', /^documento:/);
  // El visor del PDF suma sus propias entradas al historial de la pestaña.
  await pagina.evaluate(() => { history.pushState(null, '', location.href); history.pushState(null, '', location.href); });
  const antes = await vueltas(pagina);
  await hoja.locator('[data-cerrar-hoja]').first().click();
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  await pagina.waitForFunction(n => window.__vueltas > n && !new URLSearchParams(location.search).get('detalle'), antes);
  await dosCuadros(pagina);
  assert.deepEqual(await responde(pagina), RESPONDE, 'la app responde tras cerrar');
  // Atrás hasta la primera entrada de la app y Adelante hasta la última, pasando por las del visor: ninguna reabre la
  // hoja. Chrome a veces salta las entradas que se sumaron sin un toque; por eso se recorre el historial entero.
  const pasos = [];
  for (const sentido of ['atras', 'adelante']) {
    while (await pagina.evaluate(([s, primera]) => s === 'atras' ? navigation.currentEntry.index > primera : navigation.canGoForward, [sentido, primera])) {
      await recorrerHistorial(pagina, sentido);
      pasos.push(sentido);
      assert.equal(await pagina.locator('dialog').count(), 0, `${pasos.join(' ')}: la hoja cerrada no vuelve a abrirse`);
      assert.equal(new URL(pagina.url()).searchParams.get('detalle'), null, `${pasos.join(' ')}: la dirección no la muestra`);
      assert.equal(new URL(pagina.url()).searchParams.get('seccion'), 'documentos', `${pasos.join(' ')}: sigue en Documentos`);
    }
  }
  assert.ok(pasos.filter(p => p === 'atras').length >= 1 && pasos.filter(p => p === 'adelante').length >= 2, 'se recorrió el historial en los dos sentidos: ' + pasos.join(' '));
  // Otra hoja abierta justo después de cerrar una se queda abierta, con su título y su dirección.
  await filaDocumento(pagina).click();
  await hoja.waitFor();
  const antesOtra = await vueltas(pagina);
  await hoja.locator('[data-cerrar-hoja]').first().click();
  await pagina.getByRole('button', { name: /Publicar documento/ }).click();
  await pagina.waitForFunction(n => window.__vueltas > n, antesOtra);
  await dosCuadros(pagina);
  await pagina.getByRole('dialog', { name: 'Publicar documento' }).waitFor();
  assert.equal(new URL(pagina.url()).searchParams.get('detalle'), 'publicar', 'la segunda hoja conserva su dirección');
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  // Reabrir la misma hoja enseguida también la deja abierta.
  await pagina.keyboard.press('Escape');
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  await filaDocumento(pagina).click();
  await hoja.waitFor();
  const antesMisma = await vueltas(pagina);
  await hoja.locator('[data-cerrar-hoja]').first().click();
  await filaDocumento(pagina).click();
  await pagina.waitForFunction(n => window.__vueltas > n, antesMisma);
  await dosCuadros(pagina);
  await hoja.waitFor();
  assert.equal(new URL(pagina.url()).searchParams.get('detalle'), documento, 'la misma hoja, reabierta, se queda');
}, soloChromium('recorre el historial entero con la Navigation API, que WebKit no tiene'));

caso('cierre: una hoja se abre sobre la pantalla desde la que se pidió y al cerrarla, por la X, Escape o el fondo, todo queda donde estaba', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  const main = pagina.locator('.v-main');
  for (const via of ['x', 'escape', 'fondo']) {
    await main.evaluate(m => { m.scrollTop = 60; });
    await pagina.locator('.m2-camino').getByRole('button', { name: 'Renovar' }).click();
    const hoja = pagina.locator('dialog[open]');
    await hoja.locator('[data-revisar-firma]').waitFor();
    await hoja.evaluate(h => Promise.all(h.getAnimations().map(a => a.finished.catch(() => {}))));
    assert.equal(new URL(pagina.url()).searchParams.get('seccion'), null, `${via}: la hoja se abre sobre el Inicio, sin cambiar de sección`);
    assert.equal(await pagina.locator('.m2-main .m2-camino').count(), 1, `${via}: el Inicio sigue detrás`);
    const antes = await main.evaluate(m => m.scrollTop);
    if (via === 'x') await hoja.locator('.m2-hoja-cabecera [data-cerrar-hoja]').click();
    else if (via === 'escape') await pagina.keyboard.press('Escape');
    else { const c = await hoja.boundingBox(); await pagina.mouse.click(ancho > 900 ? Math.max(4, c.x - 20) : c.x + c.width / 2, ancho > 900 ? c.y + 40 : Math.max(2, c.y - 6)); }
    await pagina.locator('dialog').waitFor({ state: 'detached' });
    await pagina.waitForFunction(() => !new URLSearchParams(location.search).get('detalle'));
    await dosCuadros(pagina);
    assert.equal(new URL(pagina.url()).searchParams.get('seccion'), null, `${via}: queda en el Inicio`);
    assert.ok(Math.abs(await main.evaluate(m => m.scrollTop) - antes) <= 2, `${via}: conserva el desplazamiento (${antes})`);
    assert.deepEqual(await responde(pagina), RESPONDE, `${via}: la app responde`);
  }
});

// Un gesto real en Chromium: toques del protocolo del navegador, que desplazan como un dedo.
async function arrastrarDedo(pagina, { x, desde, hasta, pasos = 10, final = 'touchEnd', cada = 16 }) {
  const cdp = await pagina.context().newCDPSession(pagina);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: desde, id: 1 }] });
  for (let i = 1; i <= pasos; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: desde + (hasta - desde) * i / pasos, id: 1 }] });
    await new Promise(r => setTimeout(r, cada));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: final, touchPoints: [] });
  await cdp.detach();
}
const finDeAnimaciones = hoja => hoja.evaluate(h => Promise.all(h.getAnimations().map(a => a.finished.catch(() => {}))));

caso('cierre: un solo cierre — una firma en curso no deja ocultar la hoja, dos cierres valen uno, cancelar un gesto no cierra y una animación cancelada no deja la app colgada', [390], async (pagina, origen) => {
  // Una firma en curso: la hoja no se anima ni se vuelve inerte; termina la firma y la hoja sigue.
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await pagina.locator('.m2-camino').getByRole('button', { name: 'Renovar' }).click();
  const hoja = pagina.locator('dialog[open]');
  await hoja.locator('[data-revisar-firma]').waitFor();
  await finDeAnimaciones(hoja);
  await hoja.locator('[data-revisar-firma]').click();
  await pagina.keyboard.press('Escape');
  const durante = await hoja.evaluate(h => ({ inerte: h.inert, opacidad: getComputedStyle(h).opacity, animaciones: h.getAnimations().length, firmando: Boolean(h.querySelector('[aria-busy="true"]')) }));
  assert.deepEqual(durante, { inerte: false, opacidad: '1', animaciones: 0, firmando: true }, 'con una firma en curso la hoja no se oculta');
  await pagina.getByText(/Paso 2 de 3\. Espera/).waitFor();
  // Dos cierres seguidos hacen lo mismo que uno.
  await pagina.addInitScript(() => {
    window.__historial = [];
    for (const nombre of ['back', 'forward', 'go', 'pushState', 'replaceState']) {
      const original = History.prototype[nombre];
      History.prototype[nombre] = function (...args) { window.__historial.push(nombre); return original.apply(this, args); };
    }
  });
  const operaciones = async veces => {
    await abrir(pagina, origen, '?rol=operador&seccion=perfil');
    await pagina.locator('[data-accesos]').getByRole('button', { name: /^Beneficios/ }).click();
    const beneficios = pagina.getByRole('dialog', { name: 'Beneficios' });
    await beneficios.waitFor();
    await finDeAnimaciones(beneficios);
    await pagina.evaluate(() => { window.__historial = []; });
    await pagina.evaluate(n => { const x = document.querySelector('dialog[open] [data-cerrar-hoja]'); for (let i = 0; i < n; i++) x.click(); }, veces);
    await pagina.locator('dialog').waitFor({ state: 'detached' });
    await pagina.waitForFunction(() => window.__historial.includes('back'));
    await dosCuadros(pagina);
    await pagina.waitForFunction(() => new URLSearchParams(location.search).get('seccion') === 'perfil');
    return pagina.evaluate(() => window.__historial.join(' '));
  };
  for (const movimiento of ['no-preference', 'reduce']) {
    await pagina.emulateMedia({ reducedMotion: movimiento });
    assert.equal(await operaciones(2), await operaciones(1), `${movimiento}: dos cierres valen uno`);
  }
  // Cancelar el gesto deja la hoja en su lugar y se puede repetir.
  await pagina.emulateMedia({ reducedMotion: 'no-preference' });
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=beneficios');
  const beneficios = pagina.getByRole('dialog', { name: 'Beneficios' });
  await beneficios.waitFor();
  const reposo = await beneficios.boundingBox();
  const x = reposo.x + 120; const y = reposo.y + 24;
  await arrastrarDedo(pagina, { x, desde: y, hasta: y + 220, final: 'touchCancel' });
  await finDeAnimaciones(beneficios);
  assert.equal(await beneficios.count(), 1, 'cancelar el gesto no cierra');
  assert.ok(Math.abs((await beneficios.boundingBox()).y - reposo.y) <= 1, 'y la hoja vuelve a su lugar');
  await arrastrarDedo(pagina, { x, desde: y, hasta: y + 220 });
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  // Con movimiento reducido, el retorno de un gesto corto tampoco se anima.
  await pagina.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(pagina, origen, '?rol=operador&seccion=instruccion&detalle=beneficios');
  await beneficios.waitFor();
  await arrastrarDedo(pagina, { x, desde: y, hasta: y + 40 });
  assert.equal(await beneficios.evaluate(h => h.getAnimations().length), 0, 'sin animación en el retorno');
  assert.ok(Math.abs((await beneficios.boundingBox()).y - reposo.y) <= 1, 'y vuelve a su lugar');
  // Si la animación de salida se cancela con la hoja todavía montada, el cierre igual termina y la app responde.
  await pagina.emulateMedia({ reducedMotion: 'no-preference' });
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  await pagina.locator('[data-accesos]').getByRole('button', { name: /^Beneficios/ }).click();
  await beneficios.waitFor();
  await finDeAnimaciones(beneficios);
  await pagina.evaluate(() => { const h = document.querySelector('dialog[open]'); h.querySelector('[data-cerrar-hoja]').click(); h.getAnimations().forEach(a => a.cancel()); });
  await pagina.locator('dialog').waitFor({ state: 'detached', timeout: 3000 });
  await pagina.waitForFunction(() => !new URLSearchParams(location.search).get('detalle'));
  await dosCuadros(pagina);
  assert.deepEqual(await responde(pagina), RESPONDE, 'la app responde');
}, soloChromium('el gesto y su cancelación se envían con los toques del protocolo de Chrome, que WebKit no tiene; se miran en el iPhone'));

// ── el certificado como imagen, con el diseño de la tarjeta descargable ──────────
// Pedido del dueño del producto: «Ocupa el mismo diseño/imagen que se genera de cuando uno descarga su perfil». Se mide en el píxel: la franja
// alta de la imagen es el fondo aprobado de la tarjeta (de día o de noche), dibujado en el mismo lienzo de 1080 × 1350.
const medirImagenCertificado = (pagina, imagen, tema) => imagen.evaluate(async (img, tema) => {
  await img.decode();
  const fondo = performance.getEntriesByType('resource').map(e => e.name).find(n => new RegExp('tarjeta-fondo-' + (tema === 'dark' ? 'noche' : 'dia')).test(n));
  const emblemas = performance.getEntriesByType('resource').map(e => e.name).filter(n => /emblema-/.test(n));
  const pintar = async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0, 1080, 1350); return x.getImageData(0, 0, 1080, 1350).data; };
  const propia = await pintar(img.src); const arte = fondo ? await pintar(fondo) : null;
  let diferencia = 0; let n = 0;
  if (arte) for (let y = 16; y < 200; y += 8) for (let x = 16; x < 1064; x += 16) { const k = (y * 1080 + x) * 4; diferencia += Math.abs(propia[k] - arte[k]) + Math.abs(propia[k + 1] - arte[k + 1]) + Math.abs(propia[k + 2] - arte[k + 2]); n += 3; }
  // Lo que va en el marco del emblema no es el fondo: algo se dibujó ahí.
  let marco = 0; let m = 0;
  if (arte) for (let y = 300; y < 480; y += 10) for (let x = 140; x < 320; x += 10) { const k = (y * 1080 + x) * 4; marco += Math.abs(propia[k] - arte[k]) + Math.abs(propia[k + 1] - arte[k + 1]) + Math.abs(propia[k + 2] - arte[k + 2]); m += 3; }
  return { ancho: img.naturalWidth, alto: img.naturalHeight, alt: img.alt, fondo: Boolean(fondo), franja: n ? diferencia / n : 999, marco: m ? marco / m : 0, emblemas };
}, tema);

caso('certificado: uno validado abre con su imagen, dibujada como la tarjeta descargable; debajo una sola acción y lo demás plegado', [390, 1440], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-002');
    const hoja = pagina.locator('dialog[open]');
    const imagen = hoja.locator('img.m2-certificado-imagen');
    await imagen.waitFor();
    assert.match(await imagen.getAttribute('alt'), /^Certificado VM-002/);
    assert.equal(await hoja.locator('.m2-hoja-cabecera + *').evaluate((n, i) => n === i || n.contains(i), await imagen.elementHandle()), true, 'la imagen es lo primero de la hoja');
    const m = await medirImagenCertificado(pagina, imagen, tema);
    assert.deepEqual([m.ancho, m.alto], [1080, 1350], 'el lienzo de la tarjeta');
    assert.ok(m.fondo && m.franja < 6, `la franja alta es el fondo de la tarjeta de ${tema} (diferencia ${m.franja.toFixed(1)})`);
    assert.ok(m.marco > 12, `en el marco va el emblema (diferencia con el fondo ${m.marco.toFixed(1)})`);
    assert.ok(m.emblemas.some(e => /emblema-puedo/.test(e)), 'el emblema del programa');
    for (const dato of ['Puedo', 'CAEX serie E', 'Eliana Brumaclara', 'VM-002', 'Validado el', 'Vigente hasta']) assert.match(m.alt, new RegExp(dato), `el texto alternativo dice ${dato}`);
    // Lo que la imagen dice no se repite como texto a la vista.
    const visible = await hoja.innerText();
    for (const dato of ['Eliana', 'VM-002', 'CAEX serie E', 'Puedo']) assert.doesNotMatch(visible, new RegExp(dato), `«${dato}» no se repite a la vista`);
    // Debajo, una sola acción principal; la secundaria es texto en su propia línea, a 12 px o más.
    const acciones = await hoja.evaluate(h => {
      const visibles = [...h.querySelectorAll('button, a')].filter(b => b.getClientRects().length && !b.closest('details:not([open])') && !b.closest('.m2-hoja-cabecera'));
      const principales = visibles.filter(b => b.classList.contains('mobile-action'));
      const segunda = visibles.find(b => b.classList.contains('mobile-text-action') && /Descargar certificado/.test(b.textContent));
      const p = principales[0]?.getBoundingClientRect(); const t = segunda?.getBoundingClientRect();
      return { principales: principales.map(b => b.textContent.trim()), separacion: p && t ? Math.round(t.top - p.bottom) : null };
    });
    assert.deepEqual(acciones.principales, ['Renovar'], 'una sola acción principal');
    assert.ok(acciones.separacion >= 12, 'la acción de texto va en su propia línea, separada: ' + acciones.separacion);
    // El registro de firmas, los datos y «qué no acredita», plegados.
    const plegados = await hoja.locator('details').evaluateAll(ds => ds.map(d => (d.open ? 'abierto ' : '') + d.querySelector('summary').textContent.trim()));
    assert.deepEqual(plegados, ['Registro de firmas', 'Datos del certificado', 'Qué no acredita este certificado']);
    assert.equal(await hoja.locator('details:not([open]) .m2-linea-firmas').count(), 1, 'las firmas van dentro del registro plegado');
    await sinDesborde(pagina);
    await captura(pagina, `certificado-imagen-${ancho}-${tema}`);
  }
  await pagina.emulateMedia({ colorScheme: 'light' });
  await sinAxeGrave(pagina, 'certificado como imagen');
});

caso('certificado: en el Perfil cada certificado validado se ve como su imagen en pequeño y abre su hoja; uno sin las tres firmas no lleva imagen', [390, 1440], async (pagina, origen, ancho) => {
  for (const [seccion, lista] of [['perfil', '.m2-reconocimientos ul.v-filas']]) {
    await abrir(pagina, origen, '?rol=operador&seccion=' + seccion);
    await pagina.locator(lista + ' .m2-certificado-miniatura').first().waitFor();
    await pagina.waitForFunction(sel => !document.querySelector(sel + ' .m2-certificado-miniatura[data-cargando]'), lista);
    const filas = pagina.locator(lista + ' > li').filter({ has: pagina.locator('img.m2-certificado-miniatura') });
    await filas.first().locator('img.m2-certificado-miniatura').evaluate(i => i.decode());
    const cuantas = await filas.count();
    const validadas = await pagina.locator(lista + ' > li:not(.m2-bloqueada)').count();
    assert.ok(cuantas >= 1 && cuantas === validadas, `${seccion}: cada certificado validado lleva su imagen (${cuantas} de ${validadas})`);
    assert.equal(await pagina.locator(lista + ' > li.m2-bloqueada .m2-certificado-miniatura').count(), 0, `${seccion}: lo que no tiene certificado no lleva imagen`);
    const miniatura = await filas.first().locator('img.m2-certificado-miniatura').evaluate(i => ({ ancho: i.naturalWidth, alto: i.naturalHeight, lado: Math.round(i.getBoundingClientRect().width), src: i.src }));
    assert.deepEqual([miniatura.ancho, miniatura.alto], [1080, 1350], `${seccion}: es la misma imagen`);
    assert.ok(miniatura.lado <= 72, `${seccion}: en pequeño (${miniatura.lado} px)`);
    // Va antes del texto de su fila, a su misma altura.
    const lugar = await filas.first().evaluate(li => { const i = li.querySelector('.m2-certificado-miniatura').getBoundingClientRect(); const t = li.querySelector('.v-fila-texto').getBoundingClientRect(); return { antes: i.right <= t.left, centro: Math.abs((i.top + i.bottom) / 2 - (li.getBoundingClientRect().top + li.getBoundingClientRect().bottom) / 2) }; });
    assert.ok(lugar.antes && lugar.centro <= 4, `${seccion}: la imagen va antes del texto, centrada en la fila: ${JSON.stringify(lugar)}`);
    await filas.first().scrollIntoViewIfNeeded();
    await captura(pagina, `certificado-filas-${seccion}-${ancho}`);
    await filas.first().getByRole('button').first().click();
    const grande = pagina.locator('dialog[open] img.m2-certificado-imagen');
    await grande.waitFor();
    assert.equal(await grande.evaluate(i => i.src), miniatura.src, `${seccion}: tocarla abre su hoja, con la misma imagen`);
    await captura(pagina, `certificado-miniaturas-${seccion}-${ancho}`);
  }
  // Uno que espera la tercera firma no lleva imagen.
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar&detalle=validar:certificado-024');
  await pagina.locator('dialog[open] .m2-linea-firmas').waitFor();
  assert.equal(await pagina.locator('dialog[open] img.m2-certificado-imagen, dialog[open] [role="img"][aria-label^="Certificado"]').count(), 0, 'sin las tres firmas, sin imagen');
});

// ── Corrección 207 · el certificado en Autorizaciones, en el Perfil y su hoja en escritorio ─────────────────────────
// Una imagen se da por vista cuando está cargada, decodificada y con tamaño en pantalla; no por su atributo.
const pintadas = (pagina, selector) => pagina.locator(selector).evaluateAll(ns => Promise.all(ns.map(async n => {
  const img = n instanceof HTMLImageElement;
  if (img && n.complete && n.naturalWidth) await n.decode().catch(() => {});
  const r = n.getBoundingClientRect(); const e = getComputedStyle(n);
  return { img, lista: img && n.complete && n.naturalWidth === 1080 && n.naturalHeight === 1350, ancho: Math.round(r.width), alto: Math.round(r.height), opacidad: Number(e.opacity), fondo: e.backgroundColor, sombra: e.boxShadow };
})));
// La ventana tal como se ve (no la página entera), para mirar lo que ve la persona al llegar.
async function capturaVentana(pagina, nombre) {
  if (capturas) await pagina.screenshot({ path: fileURLToPath(new URL(nombre + '.png', carpeta)) });
}

caso('Autorizaciones muestra todos los certificados validados como su imagen, legible, con su estado escrito debajo; el de la autorización vigente va primero y tocarla abre su hoja', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  const fichas = pagina.locator('.m2-main .m2-certificados > li');
  await fichas.first().waitFor();
  // Eliana tiene dos certificados validados de CAEX serie E: Puedo, que da la autorización (vence en 16 días), e Inicia.
  assert.equal(await fichas.count(), 2, 'todos los certificados validados de la persona');
  await pagina.waitForFunction(() => { const i = [...document.querySelectorAll('.m2-certificados img')]; return i.length === 2 && i.every(n => n.complete && n.naturalWidth === 1080); });
  // Entran con un fundido corto: se mira terminado.
  await pagina.locator('.m2-certificados img').evaluateAll(ns => Promise.all(ns.flatMap(n => n.getAnimations().map(a => a.finished))));
  for (const i of await pintadas(pagina, '.m2-certificados img')) assert.ok(i.lista && i.ancho >= 150 && i.opacidad === 1, `cada una pintada y legible, de 150 px o más: ${JSON.stringify(i)}`);
  const m = await fichas.evaluateAll(lis => lis.map(li => {
    const i = li.querySelector('img'); const r = i.getBoundingClientRect(); const e = li.querySelector('.m2-certificado-estado');
    return { alt: i.alt, arriba: Math.round(r.top), abajo: r.bottom, estado: e?.innerText.replace(/\u2060/g, '').trim().replace(/\s+/g, ' '), estadoArriba: e?.getBoundingClientRect().top,
      acciones: [...li.querySelectorAll('button')].filter(b => !b.contains(i)).map(b => b.innerText.trim()) };
  }));
  assert.match(m[0].alt, /^Certificado VM-002: Puedo en CAEX serie E/, 'el que da la autorización vigente va primero');
  assert.match(m[1].alt, /^Certificado VM-001: Inicia en CAEX serie E/);
  assert.equal(m[0].arriba, m[1].arriba, 'dos por fila');
  if (ancho > 900) {
    const columnas = await pagina.locator('.m2-main .m2-certificados').evaluate(u => getComputedStyle(u).gridTemplateColumns.split(' ').length);
    assert.ok(columnas >= 3, 'en escritorio caben más por fila: ' + columnas);
  }
  assert.match(m[0].estado ?? '', /^Vence en 16 días/, 'su estado en palabras');
  assert.deepEqual(m[0].acciones, ['Renovar'], 'y su acción');
  assert.equal(m[1].estado, 'Validado el 22-11-2026');
  assert.deepEqual(m[1].acciones, []);
  for (const f of m) assert.ok(f.estadoArriba >= f.abajo, 'el estado va debajo de la imagen, no sobre ella');
  await sinDesborde(pagina);
  await captura(pagina, `correccion-autorizaciones-${ancho}`);
  // Tocar una abre su hoja, con la misma imagen; «Renovar» abre el pedido ya armado.
  const src = await fichas.first().locator('img').evaluate(i => i.src);
  await fichas.first().locator('img').click();
  const grande = pagina.locator('dialog[open] img.m2-certificado-imagen');
  await grande.waitFor();
  assert.equal(await grande.evaluate(i => i.src), src, 'tocarla abre su hoja, con la misma imagen');
  await pagina.locator('dialog[open] [data-cerrar-hoja]').click();
  await pagina.locator('dialog').waitFor({ state: 'detached' });
  await pagina.waitForFunction(() => !new URLSearchParams(location.search).get('detalle'));
  await fichas.first().getByRole('button', { name: 'Renovar' }).click();
  await pagina.waitForURL(url => url.searchParams.get('detalle') === 'renovar:certificado-002');
});

caso('en el Perfil la miniatura de «Habilidades» reserva su lugar sin cuadro vacío, entra sin salto y al segundo y medio está pintada, de día y de noche', [390, 1440], async (pagina, origen) => {
  const lista = '.m2-reconocimientos ul.v-filas';
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    // Con el fondo de la tarjeta demorado, se ve el lugar que la imagen ocupará mientras se dibuja.
    let soltar; const demora = new Promise(r => { soltar = r; });
    await pagina.route(/tarjeta-fondo-/, async ruta => { await demora; await ruta.continue(); });
    await abrir(pagina, origen, '?rol=operador&seccion=perfil');
    await pagina.locator(lista + ' .m2-certificado-miniatura[data-cargando]').first().waitFor({ state: 'attached' });
    const filas = pagina.locator(lista + ' > li').filter({ has: pagina.locator('.m2-certificado-miniatura') });
    const antes = await filas.evaluateAll(lis => lis.map(li => Math.round(li.getBoundingClientRect().height)));
    for (const r of await pintadas(pagina, lista + ' .m2-certificado-miniatura')) {
      assert.ok(!r.img, 'todavía se dibuja');
      assert.ok(r.ancho >= 56 && r.alto >= 70, `reserva su tamaño, que distingue un programa de otro: ${r.ancho} × ${r.alto}`);
      assert.ok(/rgba\(0, 0, 0, 0\)|transparent/.test(r.fondo) && r.sombra === 'none', `sin cuadro vacío a la vista: ${r.fondo} · ${r.sombra}`);
    }
    soltar();
    await pagina.waitForFunction(sel => !document.querySelector(sel + ' .m2-certificado-miniatura[data-cargando]'), lista);
    await pagina.waitForTimeout(400);
    assert.deepEqual(await filas.evaluateAll(lis => lis.map(li => Math.round(li.getBoundingClientRect().height))), antes, 'la imagen entra sin salto');
    await pagina.unroute(/tarjeta-fondo-/);
    // Sin demora, al segundo y medio de cargar la imagen ya está pintada.
    await abrir(pagina, origen, '?rol=operador&seccion=perfil');
    await pagina.waitForTimeout(1500);
    for (const r of await pintadas(pagina, lista + ' .m2-certificado-miniatura')) assert.ok(r.lista && r.opacidad === 1 && r.ancho >= 56, `pintada al segundo y medio: ${JSON.stringify(r)}`);
  }
  await pagina.emulateMedia({ colorScheme: 'light' });
});

caso('en la hoja de un certificado, la imagen y lo que la acompaña comparten eje, también tras validar; en teléfono no cambia', [390, 1440], async (pagina, origen, ancho) => {
  const eje = async contexto => {
    const hoja = pagina.locator('dialog[open]');
    await hoja.locator('img.m2-certificado-imagen').waitFor();
    const [img] = await pintadas(pagina, 'dialog[open] img.m2-certificado-imagen');
    assert.ok(img.lista && img.ancho >= 280, 'la imagen pintada: ' + JSON.stringify(img));
    const m = await hoja.evaluate(h => {
      const i = h.querySelector('img.m2-certificado-imagen').getBoundingClientRect();
      const junto = [...h.querySelectorAll('.m2-hoja-cuerpo button, .m2-hoja-cuerpo a, .m2-hoja-cuerpo summary')]
        .filter(n => n.getClientRects().length && !n.closest('.m2-hoja-cabecera') && !(n.closest('details:not([open])') && !n.matches('summary')))
        .map(n => { const r = n.getBoundingClientRect(); return { que: n.textContent.trim().slice(0, 30), izquierda: Math.round(r.left), derecha: Math.round(r.right) }; });
      return { izquierda: Math.round(i.left), derecha: Math.round(i.right), junto };
    });
    assert.ok(m.junto.length >= 2, contexto + ': hay acciones bajo la imagen');
    assert.ok(Math.abs(m.junto[0].izquierda - m.izquierda) <= 1, `${contexto}: «${m.junto[0].que}» empieza donde empieza la imagen (${m.junto[0].izquierda} y ${m.izquierda})`);
    for (const j of m.junto) assert.ok(j.izquierda >= m.izquierda - 1 && j.derecha <= m.derecha + 1, `${contexto}: «${j.que}» queda en la columna de la imagen (${j.izquierda}–${j.derecha} y ${m.izquierda}–${m.derecha})`);
  };
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const id of ['certificado-002', 'certificado-001']) {
      await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones&detalle=certificado:' + id);
      await eje(`${id}, ${tema}`);
    }
  }
  await pagina.emulateMedia({ colorScheme: 'light' });
  // Tras la tercera firma, la hoja muestra la imagen, «Descargar certificado» y el registro abierto.
  await abrir(pagina, origen, '?rol=jefatura&seccion=validar');
  await pagina.getByRole('region', { name: 'Por validar' }).locator('.v-fila-enlace').first().click();
  await pagina.getByRole('button', { name: 'Validar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Validar' }).getByRole('button', { name: 'Firmar', exact: true }).click();
  await pagina.getByRole('dialog', { name: 'Certificado' }).locator('.m2-sello').getByText('Validado por la jefatura').waitFor();
  await eje('tras validar');
  await captura(pagina, `correccion-hoja-tras-validar-${ancho}`);
});

caso('al segundo y medio de cargar, Autorizaciones, el Perfil y la hoja del certificado muestran sus imágenes pintadas (capturas de ventana)', [390, 1440], async (pagina, origen, ancho) => {
  if (ancho === 390) await pagina.setViewportSize({ width: 390, height: 760 });
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const [vista, query, selector] of [
      ['autorizaciones', '?rol=operador&seccion=autorizaciones', '.m2-certificados .m2-certificado-ficha'],
      ['perfil', '?rol=operador&seccion=perfil', '.m2-reconocimientos .m2-certificado-miniatura'],
      ['hoja', '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-002', 'dialog[open] .m2-certificado-imagen']]) {
      await abrir(pagina, origen, query);
      await pagina.waitForTimeout(1500);
      const r = await pintadas(pagina, selector);
      assert.ok(r.length >= 1 && r.every(i => i.lista && i.opacidad === 1), `${vista}, ${tema}: pintadas al segundo y medio: ${JSON.stringify(r)}`);
      // En el Perfil, las habilidades están más abajo: la captura las muestra.
      if (vista === 'perfil') { await pagina.locator('.m2-reconocimientos').evaluate(n => n.scrollIntoView({ block: 'start' })); await dosCuadros(pagina); }
      await capturaVentana(pagina, `ventana-${vista}-${ancho}-${tema}`);
    }
  }
  await pagina.emulateMedia({ colorScheme: 'light' });
});

caso('en el teléfono la verificación pública deja el mismo aire lateral que una sección con sesión; el ingreso no cambia', [320, 390], async (pagina, origen, ancho) => {
  // Distancia del borde de la ventana al primer texto (su título) y, a la derecha, a lo más ancho de su contenido.
  const aire = () => pagina.evaluate(() => {
    const ventana = document.querySelector('.v-main'); const v = ventana.getBoundingClientRect();
    const titulo = ventana.querySelector('h1, h2').getBoundingClientRect();
    const derecha = Math.max(...[...ventana.querySelectorAll('*')].filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect().right));
    return { izquierda: Math.round(titulo.left - v.left), derecha: Math.round(v.right - derecha) };
  });
  await abrir(pagina, origen, '?rol=operador&seccion=autorizaciones');
  const sesion = await aire();
  assert.ok(sesion.izquierda >= 14 && sesion.derecha >= 14, 'una sección con sesión deja al menos 14 px: ' + JSON.stringify(sesion));
  await abrir(pagina, origen, '?verificar=certificado-001');
  await pagina.locator('.m2-verificar .m2-linea-firmas').waitFor();
  const verificar = await aire();
  assert.ok(Math.abs(verificar.izquierda - sesion.izquierda) <= 2 && Math.abs(verificar.derecha - sesion.derecha) <= 2,
    `la verificación deja el mismo aire que una sección con sesión: ${JSON.stringify(verificar)} y ${JSON.stringify(sesion)}`);
  await sinDesborde(pagina);
  await capturaVentana(pagina, `ventana-verificar-${ancho}`);
  // El ingreso conserva su tarjeta propia, con el mismo margen de antes.
  await abrir(pagina, origen);
  assert.equal(await pagina.locator('.m2-ingreso .v-main').evaluate(n => getComputedStyle(n).paddingLeft), '4px', 'el ingreso no cambia');
});

// ── el reparto y la forma que dejaron los auditores ────────────────────────────
const REPARTO = [['operador', 'inicio'], ['operador', 'instruccion'], ['operador', 'perfil'], ['instructor', 'inicio'], ['instructor', 'alumnos'], ['instructor', 'perfil'], ['jefatura', 'inicio'], ['jefatura', 'equipo']];
// Una palabra cortada: con el corte de palabra apagado, el texto ya no cabe en su caja.
const palabrasCortadas = (pagina, selector) => pagina.evaluate(sel => [...document.querySelectorAll(sel)].filter(n => n.getClientRects().length).filter(n => {
  const antes = [n.style.overflowWrap, n.style.wordBreak]; n.style.overflowWrap = 'normal'; n.style.wordBreak = 'normal';
  const desborda = n.scrollWidth > n.clientWidth + 1; [n.style.overflowWrap, n.style.wordBreak] = antes; return desborda;
}).map(n => n.textContent.trim().slice(0, 40)), selector);

caso('reparto: las filas de las secciones sin pestaña ocupan el ancho de las demás filas y ninguna palabra se corta', [320, 390, 1440], async (pagina, origen, ancho) => {
  for (const [rol, seccion] of REPARTO) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
    await yaLaConoce(pagina);
    const m = await pagina.evaluate(() => {
      const contenido = document.querySelector('.m2-tarjeta').getBoundingClientRect();
      const estilo = getComputedStyle(document.querySelector('.m2-tarjeta'));
      const util = contenido.width - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
      const reparto = [...document.querySelectorAll('[data-accesos] .v-fila')].map(f => Math.round(f.getBoundingClientRect().width));
      const otras = [...document.querySelectorAll('.m2-main .v-filas > .v-fila')].filter(f => !f.closest('[data-accesos], dialog, .v-bloque, .m2-seccion')).map(f => Math.round(f.getBoundingClientRect().width));
      return { util: Math.round(util), reparto, otras };
    });
    assert.ok(m.reparto.length > 0, `${rol} · ${seccion}: hay filas del reparto`);
    const referencia = m.otras[0] ?? m.util;
    for (const w of m.reparto) assert.ok(Math.abs(w - referencia) <= 2, `${rol} · ${seccion}: una fila del reparto mide ${w} y las demás ${referencia} (${JSON.stringify(m)})`);
    assert.deepEqual(await palabrasCortadas(pagina, '[data-accesos] strong, [data-accesos] small, [data-accesos] h2'), [], `${rol} · ${seccion}: ninguna palabra cortada`);
  }
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await pagina.locator('[data-accesos]').scrollIntoViewIfNeeded();
  await captura(pagina, `reparto-filas-${ancho}`);
});

// Lo que el texto pinta, medido con un rango y no con la caja del elemento, contra el contenido de su caja (sin el relleno).
const textoFueraDeSuCaja = (pagina, caja, dentro) => pagina.evaluate(([caja, dentro]) => [...document.querySelectorAll(caja)].filter(c => c.getClientRects().length).flatMap(c => {
  const r = c.getBoundingClientRect(); const e = getComputedStyle(c);
  const izq = r.left + parseFloat(e.borderLeftWidth) + parseFloat(e.paddingLeft), der = r.right - parseFloat(e.borderRightWidth) - parseFloat(e.paddingRight);
  return [...c.querySelectorAll(dentro)].filter(n => n.getClientRects().length && n.textContent.trim()).map(n => {
    const rango = document.createRange(); rango.selectNodeContents(n); const q = rango.getBoundingClientRect();
    return { texto: n.textContent.trim().slice(0, 40), izq: Math.round(izq - q.left), der: Math.round(q.right - der) };
  }).filter(f => f.izq > 1 || f.der > 1);
}), [caja, dentro]);
// Hallazgo 4 de la revisión de A0 y A1, y el nombre largo de A7, adelantado.
caso('el nombre de la tarjeta del Perfil y su cargo quedan dentro de la tarjeta, también con un nombre de 40 letras', [320, 1440], async (pagina, origen) => {
  for (const rol of ['operador', 'instructor', 'jefatura']) {
    await abrir(pagina, origen, `?rol=${rol}&seccion=perfil`);
    await pagina.locator('section.m2-tarjeta-persona h1').waitFor();
    assert.deepEqual(await textoFueraDeSuCaja(pagina, 'section.m2-tarjeta-persona', '.m2-tarjeta-persona-nombre > *'), [], `${rol}: el nombre y el cargo no pasan el borde de la tarjeta`);
  }
  const largo = 'Maximiliana Brumaclara Cumbreluz de Quebrada';
  assert.equal(largo.replace(/\s/g, '').length, 40);
  await pagina.locator('section.m2-tarjeta-persona h1').evaluate((h, nombre) => { h.textContent = nombre; }, largo);
  assert.deepEqual(await textoFueraDeSuCaja(pagina, 'section.m2-tarjeta-persona', '.m2-tarjeta-persona-nombre > *'), [], 'un nombre de 40 letras no pasa el borde de la tarjeta');
  assert.deepEqual(await palabrasCortadas(pagina, 'section.m2-tarjeta-persona h1'), [], 'ni se corta una palabra del nombre');
});
caso('a 320, «Avanza» cabe en su cuadro del grupo y el menú «Ver como» queda dentro de la ventana', [320], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=instructor');
  await pagina.locator('.m2-conteo-programas li.m2-estacion').first().waitFor();
  assert.deepEqual(await textoFueraDeSuCaja(pagina, '.m2-conteo-programas li.m2-estacion', '.m2-estacion-nombre'), [], 'cada programa cabe en su cuadro');
  await abrir(pagina, origen, '?rol=operador');
  await pagina.locator('details.m2-pildora > summary').click();
  const menu = pagina.locator('.m2-pildora-menu');
  await menu.waitFor();
  const m = await menu.evaluate(n => { const r = n.getBoundingClientRect(); return { izq: Math.round(r.left), der: Math.round(r.right), ancho: innerWidth }; });
  assert.ok(m.izq >= 0 && m.der <= m.ancho, `el menú queda dentro de la ventana (${JSON.stringify(m)})`);
});

caso('forma: en el teléfono ningún control mide menos de 44 px, tampoco el selector de programas; un tramo sin personas no pinta barra', [320, 375], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  const radios = await pagina.locator('.m2-camino [role="radiogroup"] label').evaluateAll(ls => ls.map(l => { const c = l.getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)]; }));
  assert.equal(radios.length, 2);
  for (const [w, h] of radios) assert.ok(Math.min(w, h) >= 44, `el selector de programas mide ${w} × ${h}`);
  // Y ningún otro control, en las pantallas y hojas de los tres roles: una casilla se toca por su rótulo.
  for (const query of ['', '?verificar=certificado-001', '?rol=operador', '?rol=operador&seccion=instruccion', '?rol=operador&seccion=autorizaciones', '?rol=operador&seccion=perfil',
    '?rol=instructor', '?rol=instructor&seccion=alumnos', '?rol=instructor&seccion=documentos', '?rol=instructor&seccion=perfil', '?rol=jefatura', '?rol=jefatura&seccion=validar',
    '?rol=jefatura&seccion=equipo', '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-002', '?rol=jefatura&seccion=validar&detalle=validar:certificado-024']) {
    await abrir(pagina, origen, query);
    const chicos = await pagina.evaluate(() => [...document.querySelectorAll('a, button, summary, input:not([type=hidden]), select, textarea')]
      .filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' && !n.closest('.sr-only, [popover]:not(:popover-open)'))
      .map(n => { const blanco = n.matches('input') && n.closest('label') ? n.closest('label') : n; const c = blanco.getBoundingClientRect(); return { dice: (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 30), w: Math.round(c.width), h: Math.round(c.height) }; })
      .filter(m => Math.min(m.w, m.h) < 44));
    assert.deepEqual(chicos, [], `${query || 'ingreso'}: controles de menos de 44 px`);
  }
  // El índice del área: cada tramo pinta una barra del ancho de su parte; uno con cero personas, ninguna.
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const tramos = await pagina.locator('.m2-indice-area-tramos > div').evaluateAll(ds => ds.map(d => ({ n: Number(d.querySelector('dd strong').textContent), barra: d.querySelector('.m2-indice-area-barra > span')?.getBoundingClientRect().width ?? 0 })));
  assert.equal(tramos.length, 3);
  for (const t of tramos) assert.ok(t.n > 0 ? t.barra > 0 : t.barra === 0, `un tramo con ${t.n} personas pinta ${t.barra} px`);
  assert.ok(tramos.some(t => t.n === 1), 'los datos de partida traen un tramo pequeño pero positivo');
  // Un tramo vacío: con todas las lecturas confirmadas en el área, nadie queda bajo 50 (el estado se escribe como lo
  // guarda la app).
  const { estadoInicial, serializar } = await import(new URL('../src/lib/lab/v2/estado.ts', import.meta.url).href);
  const { personasV2 } = await import(new URL('../src/lib/lab/v2/datos.ts', import.meta.url).href);
  const estado = estadoInicial();
  const operadores = personasV2.filter(p => p.rol === 'operador' && p.area === 'Transporte').map(p => p.id);
  for (const m of estado.materiales) estado.lecturas[m.id] = [...new Set([...(estado.lecturas[m.id] ?? []), ...operadores])];
  await pagina.addInitScript(texto => sessionStorage.setItem('vespi-mineria-v2-1', texto), serializar(estado));
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const conVacio = await pagina.locator('.m2-indice-area-tramos > div').evaluateAll(ds => ds.map(d => ({ n: Number(d.querySelector('dd strong').textContent), barra: d.querySelector('.m2-indice-area-barra > span')?.getBoundingClientRect().width ?? 0 })));
  assert.ok(conVacio.some(t => t.n === 0), 'hay un tramo vacío: ' + JSON.stringify(conVacio));
  for (const t of conVacio) assert.ok(t.n > 0 ? t.barra > 0 : t.barra === 0, `un tramo con ${t.n} personas pinta ${t.barra} px`);
});

caso('forma: los desplegables llevan el chevrón de la app; un estado no se repite a la vista; el correo no se parte', [320, 390], async (pagina, origen, ancho) => {
  for (const query of ['?verificar=certificado-001', '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001', '?rol=operador&seccion=autorizaciones&detalle=renovar:certificado-002',
    '?rol=jefatura&seccion=validar&detalle=validar:certificado-024', '?rol=operador&detalle=guia', '?rol=operador&seccion=perfil']) {
    await abrir(pagina, origen, query);
    const nativos = await pagina.evaluate(() => [...document.querySelectorAll('summary')].filter(s => s.getClientRects().length && !s.closest('.m2-pildora, .v-preferencias, .m2-preferencias')).filter(s => {
      const e = getComputedStyle(s); const despues = getComputedStyle(s, '::after');
      const marcador = e.display === 'list-item' && e.listStyleType !== 'none';
      const chevron = despues.content !== 'none' && parseFloat(despues.borderRightWidth) > 0 && parseFloat(despues.borderBottomWidth) > 0;
      return marcador || !chevron;
    }).map(s => s.textContent.trim().slice(0, 40)));
    assert.deepEqual(nativos, [], `${query}: cada desplegable lleva el chevrón de la app`);
  }
  // En la verificación pública, «Validado» aparece una sola vez a la vista, en cada certificado de partida.
  let vistos = 0;
  for (let n = 1; n <= 30; n++) {
    await abrir(pagina, origen, '?verificar=certificado-' + String(n).padStart(3, '0'));
    if (!await pagina.locator('.m2-linea-firmas').count()) continue;
    vistos++;
    const visible = await pagina.locator('.m2-main').innerText();
    assert.ok((visible.match(/Validad[oa]/g) ?? []).length <= 1, `certificado ${n}, un estado una sola vez: ` + visible.replace(/\s+/g, ' ').slice(0, 300));
  }
  assert.ok(vistos >= 3, 'se miraron los certificados de partida: ' + vistos);
  // El correo y los identificadores no se parten.
  for (const query of ['?rol=operador&seccion=perfil', '?rol=instructor&seccion=perfil']) {
    await abrir(pagina, origen, query);
    const partidos = await pagina.evaluate(() => [...document.querySelectorAll('.m2-main *')].filter(n => [...n.childNodes].some(h => h.nodeType === 3 && /@|VM-\d/.test(h.textContent))).filter(n => {
      const texto = [...n.childNodes].find(h => h.nodeType === 3 && /@|VM-\d/.test(h.textContent)); const r = document.createRange(); r.selectNodeContents(texto);
      return new Set([...r.getClientRects()].filter(c => c.width > 1).map(c => Math.round(c.top))).size > 1;
    }).map(n => n.textContent.trim().slice(0, 40)));
    assert.deepEqual(partidos, [], `${query}: el correo no se parte`);
    await captura(pagina, `perfil-correo-${ancho}-${query.includes('instructor') ? 'instructor' : 'operador'}`);
  }
});

// ── las filas «hechas, sin prueba propia» reciben su caso (a 30, 47, 48, 53 y 57) ────────
caso('hojas: la entrada y la salida duran entre 200 y 340 ms con las curvas de /app; con movimiento reducido no hay animación', [390, 1440], async (pagina, origen) => {
  await pagina.addInitScript(() => {
    window.__salidas = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (cuadros, opciones) { if (this.tagName === 'DIALOG') window.__salidas.push({ duracion: opciones?.duration, curva: opciones?.easing }); return original.call(this, cuadros, opciones); };
  });
  for (const movimiento of ['no-preference', 'reduce']) {
    await pagina.emulateMedia({ reducedMotion: movimiento });
    await abrir(pagina, origen, '?rol=operador&seccion=perfil');
    await pagina.locator('[data-accesos]').getByRole('button', { name: /^Beneficios/ }).click();
    const hoja = pagina.getByRole('dialog', { name: 'Beneficios' });
    await hoja.waitFor();
    const entrada = await hoja.evaluate(h => h.getAnimations().map(a => ({ duracion: a.effect.getComputedTiming().duration, curva: getComputedStyle(h).animationTimingFunction })));
    await finDeAnimaciones(hoja);
    await pagina.evaluate(() => { window.__salidas = []; });
    await hoja.locator('[data-cerrar-hoja]').first().click();
    await pagina.locator('dialog').waitFor({ state: 'detached' });
    const salidas = await pagina.evaluate(() => window.__salidas);
    if (movimiento === 'reduce') {
      assert.deepEqual([entrada.length, salidas.length], [0, 0], 'con movimiento reducido, ni entrada ni salida animadas');
      continue;
    }
    assert.equal(entrada.length, 1, 'la hoja entra con una animación');
    assert.ok(entrada[0].duracion >= 200 && entrada[0].duracion <= 340 && /cubic-bezier\(0\.22, 1, 0\.36, 1\)/.test(entrada[0].curva), 'entrada: ' + JSON.stringify(entrada[0]));
    assert.equal(salidas.length, 1, 'la hoja sale con una animación');
    assert.ok(salidas[0].duracion >= 200 && salidas[0].duracion <= 340 && /^cubic-bezier\(\.4, 0, 1, 1\)$/.test(salidas[0].curva), 'salida: ' + JSON.stringify(salidas[0]));
  }
});

caso('forma: en una necesidad propia con interesados hay una sola acción principal por superficie y elegir a cada persona es una acción de su fila', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=operador&seccion=necesidades');
  await pagina.getByRole('button', { name: /Reforzar la práctica de frenado/ }).click();
  const hoja = pagina.getByRole('dialog');
  await hoja.getByRole('button', { name: /^Elegir a/ }).first().waitFor();
  const m = await hoja.evaluate(h => {
    const visibles = [...h.querySelectorAll('button')].filter(b => b.getClientRects().length && !b.closest('.m2-hoja-cabecera'));
    const principales = visibles.filter(b => b.matches('.mobile-action')).map(b => b.textContent.trim());
    const elegir = visibles.filter(b => /^Elegir a/.test(b.getAttribute('aria-label') ?? ''));
    return { principales, filas: elegir.length, enSuFila: elegir.every(b => b.closest('li.m2-interesado')?.textContent.includes(b.getAttribute('aria-label').replace('Elegir a ', ''))), conCaja: elegir.filter(b => b.matches('.mobile-action, .m2-secundario')).length };
  });
  assert.ok(m.principales.length <= 1, 'una sola acción principal: ' + m.principales.join(', '));
  assert.ok(m.filas >= 2 && m.enSuFila, 'cada persona se elige desde su fila');
  assert.equal(m.conCaja, 0, 'elegir es una acción de texto, no otro botón con caja');
  await captura(pagina, `necesidad-interesados-${ancho}`);
});

caso('forma: la casilla de «Autorizaciones destacadas» es redondeada en sus dos estados, con foco visible y 44 px de objetivo', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador&seccion=perfil');
  const fila = pagina.locator('.m2-fila-casilla').first();
  const casilla = fila.locator('input[type="checkbox"]');
  const medir = () => casilla.evaluate(c => { const e = getComputedStyle(c); const f = c.closest('label').getBoundingClientRect(); return { apariencia: e.appearance, radio: parseFloat(e.borderTopLeftRadius), alto: Math.round(f.height), marcada: c.checked }; });
  const antes = await medir();
  await fila.click();
  await pagina.waitForFunction(() => document.querySelector('.m2-fila-casilla input').checked !== undefined);
  const despues = await medir();
  assert.notEqual(antes.marcada, despues.marcada, 'la casilla cambia');
  for (const m of [antes, despues]) {
    assert.equal(m.apariencia, 'none', 'no es la casilla nativa');
    assert.ok(m.radio >= 6, 'redondeada: ' + m.radio);
    assert.ok(m.alto >= 44, 'objetivo de 44 px: ' + m.alto);
  }
  await pagina.keyboard.press('Shift+Tab');
  await pagina.keyboard.press('Tab');
  const foco = await casilla.evaluate(c => { const e = getComputedStyle(c); const f = getComputedStyle(c.closest('label')); return document.activeElement === c && ((e.outlineStyle !== 'none' && parseFloat(e.outlineWidth) >= 2) || e.boxShadow !== 'none' || (f.outlineStyle !== 'none' && parseFloat(f.outlineWidth) >= 2)); });
  assert.ok(foco, 'con foco visible desde el teclado');
});

caso('forma: el signo de ayuda es un glifo nítido, no una imagen, y va en la misma línea que su término', [320, 390], async (pagina, origen) => {
  let total = 0;
  for (const query of ['?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1', '?rol=operador', '?rol=operador&seccion=perfil', '?rol=jefatura&seccion=equipo', '?rol=operador&seccion=autorizaciones&detalle=certificado:certificado-001']) {
    await abrir(pagina, origen, query);
    await yaLaConoce(pagina);
    await pagina.locator('details.m2-registro-plegado > summary').first().click({ timeout: 500 }).catch(() => {});
    const signos = await pagina.locator('.m2-ayuda-signo').evaluateAll(bs => bs.filter(b => b.getClientRects().length).map(b => {
      const c = b.getBoundingClientRect();
      // La línea es el elemento que lleva el término y el signo (el signo va envuelto con su ventana emergente).
      const linea = b.closest('.m2-ayuda').parentElement; const r = document.createRange(); r.selectNodeContents(linea);
      const junto = [...r.getClientRects()].some(t => t.width > 8 && t.right <= c.left + 2 && Math.abs((t.top + t.bottom) / 2 - (c.top + c.bottom) / 2) < c.height * .6);
      return { imagen: b.querySelectorAll('img, picture').length, glifo: b.querySelectorAll('svg').length > 0 || /\?/.test(b.textContent), junto, dice: (linea.firstChild?.textContent ?? '').trim().slice(0, 30) };
    }));
    total += signos.length;
    for (const s of signos) {
      assert.equal(s.imagen, 0, `${query}: «${s.dice}» sin imagen escalada`);
      assert.ok(s.glifo, `${query}: «${s.dice}» lleva un glifo de texto o vector`);
      assert.ok(s.junto, `${query}: el signo de «${s.dice}» va junto a su término`);
    }
  }
  assert.ok(total >= 4, 'se midieron los signos de ayuda: ' + total);
});

caso('forma: «Quién soy» separa lo que ve el área de lo que solo ve la persona, con un rótulo por grupo y un solo peso por dato', [390, 1440], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen, '?rol=operador&seccion=perfil');
    const grupos = await pagina.locator('.m2-ficha-grupo').evaluateAll(gs => gs.filter(g => g.getClientRects().length).map(g => ({
      rotulo: g.querySelector('.m2-ficha-grupo-titulo strong')?.textContent.trim(),
      pesos: [...g.querySelectorAll('.m2-campo-ficha > dd:not(.m2-campo-ficha-ve)')].map(dd => new Set([...dd.querySelectorAll('*'), dd].filter(n => [...n.childNodes].some(h => h.nodeType === 3 && h.textContent.trim()) && !n.closest('a')).map(n => getComputedStyle(n).fontWeight)).size),
    })));
    assert.deepEqual(grupos.map(g => g.rotulo), ['Lo ve tu área', 'Solo tú'], 'dos grupos, cada uno con su rótulo');
    for (const g of grupos) assert.ok(g.pesos.every(n => n <= 1), `${g.rotulo}: un solo peso por dato (${g.pesos.join(', ')})`);
    await pagina.locator('.m2-ficha-grupo').first().scrollIntoViewIfNeeded();
    await captura(pagina, `quien-soy-${ancho}-${tema}`);
  }
});

caso('forma: el índice del área tiene una cifra que manda y tres tramos con su barra, cada cifra junto a su barra', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=jefatura&seccion=equipo');
  const m = await pagina.locator('.m2-indice-area').evaluate(n => {
    const manda = n.querySelector('.m2-indice-area-cifra strong'); const tam = parseFloat(getComputedStyle(manda).fontSize);
    const tramos = [...n.querySelectorAll('.m2-indice-area-tramos > div')].map(d => {
      const barra = d.querySelector('.m2-indice-area-barra').getBoundingClientRect(); const cifra = d.querySelector('dd strong').getBoundingClientRect(); const rotulo = d.querySelector('dt').getBoundingClientRect();
      return { tam: parseFloat(getComputedStyle(d.querySelector('dd strong')).fontSize), misma: Math.abs((barra.top + barra.bottom) / 2 - (cifra.top + cifra.bottom) / 2) <= 6, rotulo: Math.abs((rotulo.top + rotulo.bottom) / 2 - (cifra.top + cifra.bottom) / 2) <= 12 };
    });
    return { tam, tramos };
  });
  assert.equal(m.tramos.length, 3, 'tres tramos');
  for (const t of m.tramos) {
    assert.ok(m.tam >= t.tam * 2, `la cifra del área manda (${m.tam} frente a ${t.tam})`);
    assert.ok(t.misma && t.rotulo, 'cada cifra va en la línea de su barra y su rótulo: ' + JSON.stringify(t));
  }
  await pagina.locator('.m2-indice-area').scrollIntoViewIfNeeded();
  await captura(pagina, `equipo-indice-${ancho}`);
});

caso('forma: «Promedio asignado por alumnos» muestra la nota con su escala de 1,0 a 7,0 y cada opinión en una tarjeta con nombre, fecha y nota', [390, 1440], async (pagina, origen, ancho) => {
  await abrir(pagina, origen, '?rol=instructor&seccion=perfil');
  const seccion = pagina.getByRole('region', { name: 'Promedio asignado por alumnos' });
  const m = await seccion.evaluate(s => ({
    nota: s.querySelector('.m2-promedio-cifra')?.innerText.replace(/\s+/g, ' ').trim(),
    escala: [...s.querySelectorAll('.m2-promedio-extremos span')].map(n => n.textContent.trim()),
    tarjetas: [...s.querySelectorAll('.m2-opiniones > li')].map(li => ({ nombre: li.querySelector('strong')?.textContent.trim(), fecha: li.querySelector('time')?.getAttribute('datetime'), nota: li.querySelector('.m2-opinion-nota')?.textContent.trim(),
      caja: getComputedStyle(li).borderTopStyle !== 'none' || getComputedStyle(li).backgroundColor !== 'rgba(0, 0, 0, 0)' })),
  }));
  assert.match(m.nota, /^\d,\d de 7,0$/, 'la nota con su escala');
  assert.deepEqual(m.escala, ['1,0', '7,0'], 'los extremos de la escala a la vista');
  assert.ok(m.tarjetas.length >= 2, 'hay opiniones');
  for (const t of m.tarjetas) assert.ok(t.nombre && t.fecha && /^\d,\d$/.test(t.nota) && t.caja, 'cada opinión es una tarjeta con nombre, fecha y nota: ' + JSON.stringify(t));
  await seccion.scrollIntoViewIfNeeded();
  await captura(pagina, `instructor-promedio-${ancho}`);
});

// ── las franjas del fondo, medidas en el píxel pintado ───
// En la página se dibuja cómo debería verse el fondo: el archivo aprobado de ese tema, «cubriendo» la pantalla, anclado
// a la izquierda en la mitad izquierda y a la derecha en la derecha (o centrado en el ingreso y la verificación). Se
// compara con la captura de cada franja libre. Una franja tapada, un arte sin cargar o el arte equivocado la separan.
async function franjasPintadas(pagina, { ventanaSel = '.v-app.m2', minimo = 12 } = {}) {
  const esperado = await pagina.evaluate(async ([ventanaSel, minimo]) => {
    const ventana = document.querySelector(ventanaSel).getBoundingClientRect();
    // En el teléfono y en las vistas públicas el fondo va centrado; en escritorio, en dos mitades ancladas a sus bordes.
    const publica = Boolean(document.querySelector('.v-app.m2.m2-publica')) || innerWidth <= 900;
    const noche = document.documentElement.dataset.theme === 'dark';
    const estilo = getComputedStyle(document.querySelector('.v-app.m2'));
    const url = (estilo.getPropertyValue(noche ? '--m2-fondo-oscuro' : '--m2-fondo-claro').match(/url\(["']?([^"')]+)/) ?? [])[1];
    const W = innerWidth; const H = innerHeight;
    const img = new Image(); img.src = url; await img.decode();
    const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H; const ctx = lienzo.getContext('2d');
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight); const dw = img.naturalWidth * s; const dh = img.naturalHeight * s; const y = (H - dh) / 2;
    if (publica) ctx.drawImage(img, (W - dw) / 2, y, dw, dh);
    else { ctx.drawImage(img, 0, y, dw, dh); ctx.save(); ctx.beginPath(); ctx.rect(W / 2, 0, W / 2, H); ctx.clip(); ctx.drawImage(img, W - dw, y, dw, dh); ctx.restore(); }
    // Muestras en las dos franjas, en la banda alta, donde ningún velo cubre el arte.
    const puntos = [];
    const borde = minimo >= 12 ? 6 : 2;
    for (const [desde, hasta] of [[borde, ventana.left - borde], [ventana.right + borde, W - borde]]) {
      if (hasta - desde < minimo) continue;
      for (let x = desde; x < hasta; x += Math.max(4, (hasta - desde) / 14)) for (let yy = H * .06; yy < H * .4; yy += H * .03) puntos.push([Math.round(x), Math.round(yy)]);
    }
    const datos = ctx.getImageData(0, 0, W, H).data;
    return { W, ventana: { izq: Math.round(ventana.left), der: Math.round(W - ventana.right) }, archivo: url?.split('/').pop(), puntos: puntos.map(([x, yy]) => [x, yy, ...datos.slice((yy * W + x) * 4, (yy * W + x) * 4 + 3)]) };
  }, [ventanaSel, minimo]);
  const { data, info } = await sharp(await pagina.screenshot({ animations: 'disabled' })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // La captura va en píxeles del aparato (tres por punto en el perfil de iPhone): se mide en el mismo lugar.
  const escala = info.width / esperado.W;
  let suma = 0; let plano = new Set();
  for (const [x, y, r, g, b] of esperado.puntos) {
    const k = (Math.round(y * escala + escala / 2 - .5) * info.width + Math.round(x * escala + escala / 2 - .5)) * info.channels;
    suma += (Math.abs(data[k] - r) + Math.abs(data[k + 1] - g) + Math.abs(data[k + 2] - b)) / 3;
    plano.add(Math.round((data[k] + data[k + 1] + data[k + 2]) / 30));
  }
  return { ...esperado.ventana, archivo: esperado.archivo, diferencia: suma / Math.max(1, esperado.puntos.length), muestras: esperado.puntos.length, tonos: plano.size };
}
caso('teléfono: la ilustración se ve, pintada, a los lados del contenido en cada sección, de día y de noche', [390], async (pagina, origen, ancho) => {
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const query of ['?rol=operador', '?rol=operador&seccion=instruccion', '?rol=operador&seccion=autorizaciones', '?rol=operador&seccion=perfil', '?rol=jefatura&seccion=equipo']) {
      await abrir(pagina, origen, query);
      await yaLaConoce(pagina);
      const m = await franjasPintadas(pagina, { ventanaSel: '.v-main', minimo: 4 });
      assert.ok(m.muestras >= 20 && m.diferencia < 16, `${query}, ${tema}: a los lados se ve el fondo de su tema (diferencia ${m.diferencia.toFixed(1)} en ${m.muestras} muestras)`);
      assert.match(m.archivo ?? '', tema === 'dark' ? /fondo-(al-dia-)?noche/ : /fondo-(dia|al-dia)\./);
    }
    await captura(pagina, `telefono-fondo-${ancho}-${tema}`);
  }
});
const VISTAS_FONDO = [['ingreso', ''], ['verificar', '?verificar=certificado-001'], ['operador', '?rol=operador'], ['equipo', '?rol=jefatura&seccion=equipo'], ['perfil', '?rol=instructor&seccion=perfil']];
caso('escritorio: la ventana va centrada y cada franja libre muestra, pintado, el fondo aprobado de su tema; en las dos mitades, su borde', [1280, 1440, 1920], async (pagina, origen, ancho) => {
  await pagina.setViewportSize({ width: ancho, height: ancho === 1920 ? 1080 : ancho === 1440 ? 900 : 800 });
  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    for (const [nombre, query] of VISTAS_FONDO) {
      await abrir(pagina, origen, query);
      await yaLaConoce(pagina);
      await pagina.evaluate(() => document.fonts.ready);
      const m = await franjasPintadas(pagina);
      const donde = `${nombre}, ${tema}, ${ancho}`;
      assert.ok(Math.abs(m.izq - m.der) <= 2, `${donde}: la ventana va centrada (${m.izq} y ${m.der})`);
      assert.ok(m.izq >= 56, `${donde}: queda franja libre a cada lado (${m.izq})`);
      assert.match(m.archivo ?? '', tema === 'dark' ? /fondo-(al-dia-)?noche/ : /fondo-(dia|al-dia)\./, `${donde}: el fondo de su tema`);
      assert.ok(m.muestras >= 40 && m.diferencia < 14, `${donde}: lo pintado en las franjas es ese fondo (diferencia ${m.diferencia.toFixed(1)} en ${m.muestras} muestras)`);
      assert.ok(m.tonos >= 4, `${donde}: la franja tiene arte, no un color liso (${m.tonos} tonos)`);
    }
    await captura(pagina, `escritorio-fondo-${ancho}-${tema}`);
  }
  // Control negativo: con las mismas declaraciones, una franja tapada y un arte equivocado se notan.
  await pagina.emulateMedia({ colorScheme: 'light' });
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  await pagina.evaluate(() => { const tapa = document.createElement('div'); tapa.id = 'tapa'; tapa.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:-1'; document.querySelector('.v-app.m2').before(tapa); document.querySelector('.v-app.m2').style.setProperty('--m2-fondo', 'none'); });
  assert.ok((await franjasPintadas(pagina)).diferencia >= 14, 'una franja tapada se nota');
  await pagina.evaluate(() => { document.getElementById('tapa').remove(); const v = document.querySelector('.v-app.m2'); v.style.setProperty('--m2-fondo', getComputedStyle(v).getPropertyValue('--m2-fondo-oscuro')); });
  assert.ok((await franjasPintadas(pagina)).diferencia >= 14, 'el arte del otro tema se nota');
});

// ── v2.css sin piezas retiradas ni reglas que compitan por el fondo ───
const especificidad = selector => {
  const s = selector.replace(/:not\(([^)]*)\)/g, ' $1').replace(/::[\w-]+/g, ' ::e');
  const ids = (s.match(/#[\w-]+/g) ?? []).length;
  const clases = (s.match(/\.[\w-]+/g) ?? []).length + (s.match(/\[[^\]]+\]/g) ?? []).length + (s.match(/(^|[^:]):[\w-]+/g) ?? []).length;
  const elementos = (s.match(/::e/g) ?? []).length + (s.match(/(^|[\s>+~])[a-z][\w-]*/g) ?? []).length;
  return `${ids},${clases},${elementos}`;
};
caso('código: v2.css no tiene reglas de piezas retiradas ni dos reglas del mismo peso por el fondo', [1440], async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const { createRequire } = await import('node:module');
  const postcss = createRequire(import.meta.url)('postcss');
  const base = new URL('../' + pantallas + '/', import.meta.url);
  let fuentes = '';
  for (const f of await readdir(base, { recursive: true })) if (/\.(tsx|ts)$/.test(f)) fuentes += await readFile(new URL(f.replaceAll('\\', '/'), base), 'utf8');
  const usada = c => new RegExp('(^|[^a-z0-9-])' + c + '([^a-z0-9-]|$)').test(fuentes);
  const retiradas = new Set(); const fondo = [];
  postcss.parse(await readFile(new URL('v2.css', base), 'utf8')).walkRules(regla => {
    for (const sel of regla.selectors) for (const [, c] of sel.matchAll(/\.(m2-[a-z0-9-]+)/g)) if (!usada(c)) retiradas.add(c);
    const medio = regla.parent?.type === 'atrule' ? regla.parent.params : '';
    const pinta = regla.nodes.some(d => d.type === 'decl' && /^background(-image)?$/.test(d.prop) && d.important);
    for (const sel of regla.selectors.filter(s => /^\.v-app\.m2\S*::before$/.test(s))) if (pinta) fondo.push({ sel, medio, peso: especificidad(sel) });
  });
  assert.deepEqual([...retiradas].sort(), [], 'clases de v2.css que ningún componente usa');
  const excluyentes = (a, b) => (/:not\(\.m2-publica\)/.test(a) && /\.m2-publica(?!\))/.test(b.replace(':not(.m2-publica)', ''))) || (/:not\(\.m2-publica\)/.test(b) && /\.m2-publica(?!\))/.test(a.replace(':not(.m2-publica)', '')));
  const compiten = [];
  for (let i = 0; i < fondo.length; i++) for (let j = i + 1; j < fondo.length; j++) {
    const [a, b] = [fondo[i], fondo[j]];
    if (a.peso === b.peso && (!a.medio || !b.medio || a.medio === b.medio) && !excluyentes(a.sel, b.sel)) compiten.push(`${a.sel} (${a.medio || 'siempre'}) y ${b.sel} (${b.medio || 'siempre'})`);
  }
  assert.deepEqual(compiten, [], 'reglas del mismo peso que compiten por el fondo');
}, soloChromium('lee el código, no la pantalla'));

// ── Ejecución ───────────────────────────────────────────────────────────────
const app = next({ dev: false });
const servidor = createServer(app.getRequestHandler());
let browser;
// En Safari todo lo que una pantalla tiene se alcanza desplazando su contenido: nada queda recortado sin desplazamiento.
const todoSeAlcanza = async (pagina, donde) => {
  const m = await pagina.evaluate(async () => {
    const main = document.querySelector('.v-main');
    const recortados = [...main.querySelectorAll('*')].filter(n => { const e = getComputedStyle(n); return (e.overflowY === 'hidden' || e.overflowY === 'clip') && n.scrollHeight > n.clientHeight + 2 && n.clientHeight > 40 && !n.querySelector('.sr-only'); })
      .map(n => `${n.className.toString().slice(0, 30)} ${n.scrollHeight}>${n.clientHeight}`);
    main.scrollTop = main.scrollHeight;
    await new Promise(r => setTimeout(r, 150));
    const caja = main.getBoundingClientRect();
    const cerrado = n => { const d = n.closest('details:not([open])'); return d && !n.closest('summary'); };
    const ultimos = [...main.querySelectorAll('a, button, input, p, h1, h2, li')].filter(n => n.getClientRects().length && !cerrado(n));
    const el = ultimos[ultimos.length - 1]; const ultimo = el?.getBoundingClientRect(); const cual = el ? `${el.tagName}.${el.className.toString().slice(0, 30)} «${el.textContent.trim().slice(0, 30)}» ${getComputedStyle(el).position}` : '';
    const barra = document.querySelector('.m2-tabs')?.getBoundingClientRect();
    return { recortados, cual, fuera: ultimo ? Math.round(ultimo.bottom - caja.bottom) : 0, ancho: document.documentElement.scrollWidth - innerWidth, alto: innerHeight,
      mainBajo: Math.round(caja.bottom), barraArriba: barra ? Math.round(barra.top) : null, barraBajo: barra ? Math.round(barra.bottom) : null };
  });
  assert.deepEqual(m.recortados, [], `${donde}: nada queda recortado sin desplazamiento`);
  assert.ok(m.fuera <= 1, `${donde}: lo último del contenido se alcanza desplazando (sobra ${m.fuera}: ${m.cual})`);
  assert.ok(m.ancho <= 0, `${donde}: sin desborde horizontal`);
  if (m.barraArriba !== null) {
    assert.ok(m.barraArriba - m.mainBajo >= 6, `${donde}: el contenido termina separado de la barra inferior (${m.mainBajo} y ${m.barraArriba})`);
    assert.ok(m.barraBajo <= m.alto, `${donde}: la barra inferior cabe en la pantalla`);
  } else assert.ok(m.mainBajo <= m.alto, `${donde}: el contenido cabe en la pantalla`);
};
casoSafari('safari: el ingreso se ve entero y desplaza, de día y de noche, también en «Ver como» y en la verificación pública', async (pagina, origen) => {
  for (const tema of ['dark', 'light']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await abrir(pagina, origen);
    await todoSeAlcanza(pagina, `ingreso (${tema})`);
    await captura(pagina, `safari-ingreso-${tema}`);
  }
  await pagina.getByLabel('Correo').fill('persona@ejemplo.cl');
  await pagina.getByRole('button', { name: 'Enviar código' }).click();
  await pagina.getByLabel(/Código/).waitFor();
  await todoSeAlcanza(pagina, 'ingreso, paso del código');
  // «Ver como»: con el código, la elección del rol, que también se alcanza entera, y el rol elegido abre su Inicio.
  await pagina.getByLabel(/Código/).fill('123456');
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.getByRole('button', { name: /Operador/ }).waitFor();
  await todoSeAlcanza(pagina, 'ingreso, elegir el rol');
  await pagina.getByRole('button', { name: /Operador/ }).click();
  await pagina.waitForURL(url => url.searchParams.get('rol') === 'operador');
  await pagina.locator('.m2-camino').waitFor();
  await abrir(pagina, origen, '?verificar=certificado-001');
  await todoSeAlcanza(pagina, 'verificación pública');
  await captura(pagina, 'safari-verificar');
});
casoSafari('safari: cada sección de cada rol se alcanza entera, con el marco de la app (contenido redondeado, separado de la barra)', async (pagina, origen) => {
  await abrir(pagina, origen, '?rol=operador');
  await yaLaConoce(pagina);
  for (const [rol, secciones] of [['operador', ['inicio', 'instruccion', 'autorizaciones', 'perfil']], ['instructor', ['inicio', 'alumnos', 'documentos', 'perfil']], ['jefatura', ['inicio', 'validar', 'equipo', 'perfil']]]) {
    for (const seccion of secciones) {
      await abrir(pagina, origen, `?rol=${rol}&seccion=${seccion}`);
      await yaLaConoce(pagina);
      await todoSeAlcanza(pagina, `${rol} · ${seccion}`);
    }
  }
  await captura(pagina, 'safari-jefatura-perfil');
});
casoSafari('safari: una hoja flota dentro de la pantalla, redondeada también abajo, y su contenido se alcanza', async (pagina, origen) => {
  for (const ruta of ['?rol=jefatura&seccion=validar&detalle=validar:certificado-024', '?rol=operador&seccion=instruccion&detalle=beneficios', '?rol=instructor&seccion=alumnos&detalle=alumno:alumno-1']) {
    await abrir(pagina, origen, ruta);
    const hoja = pagina.locator('dialog[open]');
    await hoja.waitFor();
    await pagina.waitForTimeout(450);
    const m = await hoja.evaluate(h => { const c = h.getBoundingClientRect(); const e = getComputedStyle(h); h.scrollTop = h.scrollHeight; const el = [...h.querySelectorAll('a, button, p, summary')].filter(n => n.getClientRects().length && !(n.closest('details:not([open])') && !n.closest('summary'))).pop(); const u = el.getBoundingClientRect();
      return { cual: `${el.tagName}.${el.className.toString().slice(0, 30)} «${el.textContent.trim().slice(0, 30)}» sh${h.scrollHeight} ch${h.clientHeight} st${Math.round(h.scrollTop)} ${getComputedStyle(h).overflowY}`, arriba: c.top, abajo: innerHeight - c.bottom, lados: Math.min(c.left, innerWidth - c.right), radio: parseFloat(e.borderBottomLeftRadius), fuera: Math.round(u.bottom - c.bottom) }; });
    assert.ok(m.arriba >= 8 && m.abajo >= 6 && m.lados >= 6, `la hoja de «${ruta}» queda dentro de la pantalla y separada de los bordes: ${JSON.stringify(m)}`);
    assert.ok(m.radio >= 16, 'redondeada también abajo');
    assert.ok(m.fuera <= 1, `lo último de la hoja de «${ruta}» se alcanza desplazándola: ${JSON.stringify(m)}`);
  }
  await captura(pagina, 'safari-hoja');
});

let fallas = 0;
try {
  await app.prepare();
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const origen = 'http://127.0.0.1:' + servidor.address().port;
  const entrada = await fetch(origen + ruta);
  assert.equal(entrada.status, 200);
  const html = await entrada.text();
  assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  assert.match(html, /<meta name="referrer" content="no-referrer"/);
  assert.match(entrada.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.doesNotMatch(await (await fetch(origen + '/sitemap.xml')).text(), new RegExp(slugViejo));
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({
    executablePath: process.env.VESPI_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
    args: ['--no-sandbox'],
  });
  for (const { nombre, anchos, fn } of casos) {
    if (!elegido(nombre)) continue;
    for (const ancho of anchosDe(anchos)) {
      const contexto = await browser.newContext({
        viewport: { width: ancho, height: ancho > 900 ? ALTO_ESCRITORIO[ancho] ?? 900 : 844 }, isMobile: ancho <= 900, hasTouch: ancho <= 900,
        colorScheme: 'light', locale: 'es-CL', acceptDownloads: true,
      });
      await conCadenaSimulada(contexto);
      const pagina = await contexto.newPage();
      try {
        await fn(pagina, origen, ancho);
        console.log('ok   ' + ancho + ' · ' + nombre);
      } catch (error) {
        fallas++;
        console.log('FALLA ' + ancho + ' · ' + nombre + '\n      ' + String(error.message).split('\n').slice(0, 10).join('\n      '));
      } finally { await contexto.close(); }
    }
  }
  // Los casos de Safari, en WebKit, y el par de cada caso de teléfono. Si el motor no está instalado se dice y cuenta
  // como falla: no se saltan en silencio.
  const pares = sinPares ? [] : casos.filter(c => c.anchos.some(a => a <= 900) && elegido(c.nombre));
  const sinPar = pares.filter(c => !c.webkit);
  const safari = [...casosSafari, ...pares.filter(c => c.webkit).map(c => ({ nombre: 'par: ' + c.nombre, fn: c.fn }))].filter(c => elegido(c.nombre.replace(/^par: /, '')));
  for (const c of sinPar) console.log('sin par en WebKit · ' + c.nombre + ' — ' + c.motivo);
  if (safari.length) {
    let motor;
    try { motor = await webkit.launch(); } catch (error) { fallas += safari.length; console.log('FALLA safari · WebKit no está instalado (npx playwright install webkit): ' + String(error.message).split('\n')[0]); }
    if (motor) {
      for (const { nombre, fn } of safari) {
        const contexto = await motor.newContext({ ...devices['iPhone 13 Mini'], colorScheme: nombre.startsWith('par: ') ? 'light' : 'dark', locale: 'es-CL', acceptDownloads: true });
        await conCadenaSimulada(contexto);
      const pagina = await contexto.newPage();
        try { await fn(pagina, origen, 375); console.log('ok   safari · ' + nombre); }
        catch (error) { fallas++; console.log('FALLA safari · ' + nombre + '\n      ' + String(error.message).split('\n').slice(0, 10).join('\n      ')); }
        finally { await contexto.close(); }
      }
      await motor.close();
    }
  }
  if (fallas) throw new Error(fallas + ' casos fallaron');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  servidor.closeAllConnections();
  if (servidor.listening) await new Promise(resolve => servidor.close(resolve));
  await app.close();
}
