// npm run build && node tests/lab-firmas.mjs --built [--capturas] [--testnet] [--caso="part|other"] [--sin-pares]
// The passkey signatures of the request and the certification (A2): the walk in Chromium, with the chain simulated
// (tests/cadena-simulada.mjs) where it says so, and, with --testnet, one case with the real Smart Account Kit, a
// virtual authenticator and Stellar testnet: it creates a real wallet and signs with it, in two visits at once.
// Each phone case also runs in WebKit with the «iPhone 13 Mini» profile, where the passkey is always simulated.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import next from 'next';
import { chromium, devices, webkit } from 'playwright';
import { conCadenaSimulada } from './cadena-simulada.mjs';
import { estadoInicial } from '../src/lib/lab/v2/estado.ts';

assert.ok(process.argv.includes('--built'), 'Run npm run build and try again with --built.');
const build = await stat(new URL('../.next/BUILD_ID', import.meta.url));
// src/lib/chain is not checked: the chain lane changes it in parallel, and each build takes it as it is.
for (const directorio of ['src/app/(lab)', 'src/lib/lab/v2']) {
  const fuente = new URL('../' + directorio + '/', import.meta.url);
  for (const archivo of await readdir(fuente, { recursive: true })) {
    const info = await stat(new URL(archivo, fuente));
    if (info.isFile() && !archivo.endsWith('.test.ts')) assert.ok(build.mtimeMs >= info.mtimeMs, 'Build again: ' + archivo);
  }
}
const capturas = process.argv.includes('--capturas');
const testnet = process.argv.includes('--testnet');
const carpeta = process.env.CAP_DIR ? pathToFileURL(process.env.CAP_DIR.replace(/[\/]?$/, '/')) : new URL('../captures/firmas/', import.meta.url);
if (capturas) await mkdir(carpeta, { recursive: true });
const manifiesto = [];
const soloCaso = process.argv.find(a => a.startsWith('--caso='))?.slice(7);
const sinPares = process.argv.includes('--sin-pares');
const elegido = nombre => !soloCaso || soloCaso.split('|').some(parte => nombre.includes(parte));

const casos = [];
/** `sim`: false for the real testnet; otherwise the options of the simulation (conLlaves, control). */
const caso = (nombre, anchos, fn, { sim = { conLlaves: true }, webkit = true, motivo = '', red = false } = {}) => casos.push({ nombre, anchos, fn, sim, webkit, motivo, red });

// ── Helpers ─────────────────────────────────────────────────────────────────
const en = (query = '') => '?lang=en' + (query ? '&' + query.replace(/^\?/, '') : '');
async function abrir(pagina, origen, query = '') {
  await pagina.goto(origen + '/' + query);
  await pagina.locator('[data-maqueta-lista]').waitFor();
}
const hoja = pagina => pagina.locator('dialog[open]');
const boton = pagina => pagina.locator('dialog[open] [data-revisar-firma]');
const toques = { n: 0 };
async function tocar(pagina) { toques.n++; await boton(pagina).click(); }
/** Changes the simulation now and after a reload. */
const sim = (pagina, cambios) => pagina.evaluate(c => {
  Object.assign(window.__vespiSim, c);
  const guardado = JSON.parse(sessionStorage.getItem('__vespi-sim-control') ?? '{}');
  sessionStorage.setItem('__vespi-sim-control', JSON.stringify({ ...guardado, ...c }));
}, cambios);
const llamadas = pagina => pagina.evaluate(() => ({ ...window.__vespiSim.llamadas }));
const maqueta = pagina => pagina.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mineria-v2-1') ?? 'null'));
const firmas = pagina => pagina.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mining-firmas-1') ?? 'null'));
const visita = pagina => pagina.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mining-visit-1') ?? 'null'));
const recibos = async pagina => (await maqueta(pagina))?.recibos ?? estadoInicial().recibos;

/** The operator's request, up to the review sheet. `programa` picks another program than the assigned one. */
async function abrirPedido(pagina, origen, programa = 'Más', equipment = 'CAEX serie E') {
  await abrir(pagina, origen, en('rol=operador&seccion=instruccion'));
  await pagina.getByRole('button', { name: 'Request evaluation' }).first().click();
  await pagina.getByLabel('Program', { exact: true }).selectOption(programa);
  await pagina.getByLabel('Equipment', { exact: true }).fill(equipment);
  await pagina.getByLabel('Topic', { exact: true }).fill('Equipment evaluation');
  await pagina.getByRole('button', { name: 'Review before signing' }).click();
  await boton(pagina).waitFor();
}
/** Taps until the sheet is gone (signed and closed) and returns how many taps it took. */
async function firmarHastaCerrar(pagina, limite = 90_000) {
  let n = 0;
  const t0 = Date.now();
  for (;;) {
    // Read the button once: it can leave the page between two reads.
    const b = await boton(pagina).evaluateAll(bs => bs[0] ? { fase: bs[0].dataset.fase, activo: !bs[0].disabled } : null);
    if (!b) break;
    if ((b.fase === 'lista' || b.fase === 'continuar') && b.activo) {
      if (n && b.fase === 'lista') throw new Error('the step reopened: ' + await hoja(pagina).locator('[role="alert"]').allInnerTexts());
      await tocar(pagina); n++;
    }
    assert.ok(Date.now() - t0 < limite, 'the signature did not finish in ' + limite / 1000 + ' s; phase ' + b.fase);
    await pagina.waitForTimeout(100);
  }
  return n;
}
async function captura(pagina, pantalla, estado, ancho, motor, extra = {}) {
  if (!capturas) return;
  const idioma = extra.idioma ?? 'en';
  const tema = extra.tema ?? 'claro';
  const archivo = `${pantalla}.${estado}.${idioma}.${motor === 'webkit' ? 'webkit-iphone13mini' : 'chromium-' + ancho}${tema === 'oscuro' ? '.oscuro' : ''}.png`;
  await pagina.waitForTimeout(250);
  await pagina.screenshot({ path: fileURLToPath(new URL(archivo, carpeta)), fullPage: false });
  manifiesto.push({ pantalla, estado, ancho: motor === 'webkit' ? 375 : ancho, motor: motor === 'webkit' ? 'webkit (iPhone 13 mini; passkey simulada)' : 'chromium', idioma, tema, archivo });
}
async function sinAxeGrave(pagina, contexto) {
  const { violations } = await new AxeBuilder({ page: pagina }).analyze();
  const graves = violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  assert.deepEqual(graves.map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(', ')), [], 'axe on ' + contexto);
}
/** Opens a step's window as a person does: hover with a mouse, tap on a phone. */
async function abrirPaso(pagina, paso, ancho) {
  await pagina.locator('.m2-ventana:popover-open').evaluateAll(vs => vs.forEach(v => v.hidePopover()));
  if (ancho > 900) { await pagina.mouse.move(0, 0); await paso.hover(); } else await paso.tap();
  await pagina.locator('.m2-ventana:popover-open').waitFor();
}
const visible = async (locator, que) => assert.ok(await locator.isVisible(), que + ' is visible');
const enPantalla = async (pagina, locator, que) => {
  await visible(locator, que);
  const caja = await locator.boundingBox();
  const alto = pagina.viewportSize().height;
  assert.ok(caja && caja.y >= 0 && caja.y + caja.height <= alto, `${que} is on screen without scrolling (${JSON.stringify(caja)}, viewport ${alto})`);
};

// ── Cases ───────────────────────────────────────────────────────────────────

caso('first signature of a role takes two taps, the next one', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await hoja(pagina).getByText('The first time, your passkey is created: one tap to create it and one to sign.').waitFor();
  const antes = (await recibos(pagina)).length;
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="continuar"]').waitFor();
  await hoja(pagina).getByText('Your account is ready. Tap to sign with your passkey.').waitFor();
  assert.equal(await boton(pagina).innerText(), 'Sign with your passkey');
  assert.equal((await recibos(pagina)).length, antes, 'creating the passkey does not sign the step');
  assert.equal(await firmarHastaCerrar(pagina), 1, 'the second tap signs');
  assert.deepEqual(await llamadas(pagina), { crear: 1, firmar: 1, grifo: 1 });
  assert.equal((await recibos(pagina)).length, antes + 1, 'the request exists once anchored');
  // The next signature of the same role: one tap.
  await abrirPedido(pagina, origen, 'Avanza');
  assert.equal(await hoja(pagina).getByText(/The first time/).count(), 0);
  assert.equal(await firmarHastaCerrar(pagina), 1);
  assert.deepEqual(await llamadas(pagina), { crear: 1, firmar: 2, grifo: 1 }, 'no second passkey, no second faucet call');
}, { sim: { conLlaves: false } });

caso('a step does not advance until the anchor confirms', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'lenta' });
  const antes = await recibos(pagina);
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="red"]').waitFor();
  await pagina.waitForTimeout(1500);
  assert.equal((await recibos(pagina)).length, antes.length, 'while the network has not confirmed, the request is not in the app');
  assert.equal((await firmas(pagina)).ancladas.length, 0);
  await sim(pagina, { soltar: true });
  await boton(pagina).waitFor({ state: 'detached', timeout: 10_000 });
  assert.equal((await recibos(pagina)).length, antes.length + 1, 'confirmed: the request exists');
  const [anclada] = (await firmas(pagina)).ancladas;
  const nuevo = (await recibos(pagina)).find(r => !antes.some(a => a.id === r.id));
  assert.equal(anclada.certificationId, nuevo.id, 'the anchored receipt names the certification the app created');
  assert.equal(anclada.at, nuevo.pasos[0].fecha, 'and its date');
});

caso('cancelled passkey leaves the step open and says so', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { passkey: 'cancela' });
  const antes = (await recibos(pagina)).length;
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText('The passkey was not used. The step is still unsigned: you can sign whenever you want.').waitFor();
  assert.ok(await boton(pagina).isEnabled(), 'the step stays open');
  assert.equal(await boton(pagina).innerText(), 'Sign and send');
  assert.equal((await recibos(pagina)).length, antes);
  assert.deepEqual((await visita(pagina)).pending, [], 'nothing waits for the network');
  await sim(pagina, { passkey: 'ok' });
  assert.equal(await firmarHastaCerrar(pagina), 1, 'signing again works');
});

caso('passkeys unavailable keeps the step open and shows the link to open the demo on a phone', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await tocar(pagina);
  const aviso = hoja(pagina).getByRole('alert');
  await aviso.getByText(/This browser does not support passkeys\. Open the demo on your phone:/).waitFor();
  assert.equal(await aviso.getByRole('link').getAttribute('href'), origen + '/');
  assert.ok(await boton(pagina).isEnabled());
  assert.deepEqual(await llamadas(pagina), { crear: 0, firmar: 0, grifo: 0 }, 'nothing was asked of the network');
}, { sim: { conLlaves: false, control: { passkeys: false } } });

caso('the faucet fails: the step says so and trying again goes on from there', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { grifo: 'falla' });
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText(/The testnet did not deliver the test funds/).waitFor();
  assert.equal(await boton(pagina).innerText(), 'Try again');
  const fee = (await visita(pagina)).feeAccount.publicKey;
  await sim(pagina, { grifo: 'ok' });
  assert.equal(await firmarHastaCerrar(pagina), 2, 'try again, then the second tap of the first time');
  assert.equal((await visita(pagina)).feeAccount.publicKey, fee, 'the same fee account: no second one');
  assert.equal((await llamadas(pagina)).grifo, 2);
}, { sim: { conLlaves: false } });

caso('a slow network shows what it waits for and since when; an error and a 60 s wait reopen the step', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'lenta' });
  await tocar(pagina);
  const espera = hoja(pagina).getByRole('status').filter({ hasText: /Waiting for the Stellar testnet to confirm it, since \d\d:\d\d:\d\d\./ });
  await espera.waitFor();
  // An error from the network: refused, the step is open again and says what to do.
  await sim(pagina, { red: 'error' });
  await hoja(pagina).getByRole('alert').getByText('The network refused the signature. The step is still unsigned: try again.').waitFor();
  assert.equal(await boton(pagina).innerText(), 'Try again');
  // 60 seconds without a confirmation.
  await sim(pagina, { red: 'lenta', soltar: false });
  const t0 = Date.now();
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText(/The network did not confirm the signature within 60 seconds\. The step is open again/).waitFor({ timeout: 75_000 });
  const segundos = (Date.now() - t0) / 1000;
  assert.ok(segundos >= 59 && segundos < 70, 'it gave up at 60 s: ' + segundos);
  assert.ok(await boton(pagina).isEnabled());
}, { webkit: false, motivo: 'waits 60 s; the screen is the same in WebKit (the captures show it)' });

caso('a refused signature no longer shows as waiting on Home', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'error' });
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText(/The network refused the signature/).waitFor();
  await hoja(pagina).getByRole('button', { name: 'Cancel' }).click();
  await hoja(pagina).waitFor({ state: 'detached' });
  await pagina.locator('a[data-seccion="inicio"]:visible').click();
  await pagina.waitForURL(url => !url.searchParams.has('seccion') || url.searchParams.get('seccion') === 'inicio');
  assert.equal(await pagina.locator('[data-que-sigue="espera"]').count(), 0);
  assert.equal((await firmas(pagina)).enCurso.length, 0);
});

caso('a different request cannot inherit a pending signature', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'lenta', soltar: false });
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="red"]').waitFor();
  await hoja(pagina).getByRole('button', { name: 'Cancel' }).click();
  await hoja(pagina).waitFor({ state: 'detached' });
  await pagina.getByRole('button', { name: 'Request evaluation' }).first().click();
  await pagina.getByLabel('Program', { exact: true }).selectOption('Avanza');
  await pagina.getByLabel('Equipment', { exact: true }).fill('CAEX serie E');
  await pagina.getByLabel('Topic', { exact: true }).fill('Equipment evaluation');
  await pagina.getByRole('button', { name: 'Review before signing' }).click();
  assert.equal(await boton(pagina).count(), 0, 'another request has not been signed');
  assert.ok(await hoja(pagina).getByRole('status').getByText('An earlier request is still waiting for confirmation.').isVisible());
  assert.equal((await llamadas(pagina)).firmar, 1);
  await sim(pagina, { red: 'ok', soltar: true });
  await hoja(pagina).getByRole('button', { name: 'Sign and send' }).waitFor();
  assert.ok((await recibos(pagina)).some(recibo => recibo.id === 'certificado-100' && recibo.programa === 'Más'));
  assert.equal((await llamadas(pagina)).firmar, 1, 'the second request now needs its own signature');
});

caso('the network drops after the signature left: it says so, and the step reconciles when the network is back', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'corte' });
  const antes = (await recibos(pagina)).length;
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText(/The signature left, but the connection dropped before it was confirmed\. No need to sign again: check it when the connection is back\./).waitFor();
  assert.equal(await boton(pagina).innerText(), 'Check again');
  const firmasAntes = (await llamadas(pagina)).firmar;
  await sim(pagina, { red: 'ok' });
  await tocar(pagina);
  await boton(pagina).waitFor({ state: 'detached', timeout: 10_000 });
  assert.equal((await llamadas(pagina)).firmar, firmasAntes, 'the passkey was not asked again');
  assert.equal((await recibos(pagina)).length, antes + 1);
});

caso('the sheet can be closed while waiting and the step reconciles on return', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await sim(pagina, { red: 'lenta' });
  const antes = (await recibos(pagina)).length;
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="red"]').waitFor();
  await hoja(pagina).getByRole('button', { name: 'Cancel' }).click();
  await hoja(pagina).waitFor({ state: 'detached' });
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('[data-que-sigue="espera"]').getByText(/Your signature is waiting for the Stellar testnet to confirm it, since \d\d:\d\d:\d\d\./).waitFor();
  assert.equal((await recibos(pagina)).length, antes, 'still not applied');
  // The network confirms while the visitor is away; on return (a reload) the step is read from the chain.
  await sim(pagina, { red: 'ok' });
  await pagina.reload();
  await pagina.locator('[data-maqueta-lista]').waitFor();
  await pagina.locator('[data-que-sigue="instructor"]').waitFor({ timeout: 10_000 });
  assert.equal((await recibos(pagina)).length, antes + 1, 'applied once');
  assert.equal((await llamadas(pagina)).firmar, 1, 'signed once');
});

caso('after the request is signed, What’s next names the instructor and takes there; after certifying, the supervisor', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await firmarHastaCerrar(pagina);
  await abrir(pagina, origen, en('rol=operador'));
  const paso = pagina.locator('.m2-camino-paso');
  await paso.getByText('What’s next: the instructor accepts your request and certifies it.').waitFor();
  await visible(paso.getByText(/Your request was signed and anchored on Stellar at \d\d:\d\d\./), 'the why');
  assert.equal(await paso.getByRole('button').count(), 1, 'one action');
  await paso.getByRole('button', { name: 'View as Instructor' }).click();
  await pagina.waitForURL(/rol=instructor/);
  // The instructor accepts, completes the ten steps and certifies.
  const id = (await firmas(pagina)).ancladas[0].certificationId;
  await abrir(pagina, origen, en('rol=instructor&seccion=alumnos&detalle=alumno:alumno-1'));
  await hoja(pagina).getByRole('button', { name: 'Accept request' }).click();
  for (let i = 0; i < 10; i++) await hoja(pagina).getByRole('button', { name: /^Complete:/ }).click();
  await hoja(pagina).getByRole('button', { name: 'Certify', exact: true }).click();
  await boton(pagina).waitFor();
  await firmarHastaCerrar(pagina);
  assert.ok((await recibos(pagina)).find(r => r.id === id).pasos[1].fecha, 'certified');
  await abrir(pagina, origen, en('rol=instructor'));
  await pagina.getByText('What’s next: the supervisor validates the certificate.').waitFor();
  await pagina.getByRole('button', { name: 'View as Supervisor' }).click();
  await pagina.waitForURL(/rol=jefatura/);
  // The operator's Home no longer says it: the step that follows is not hers.
  await abrir(pagina, origen, en('rol=operador'));
  assert.equal(await pagina.locator('[data-que-sigue]').count(), 0);
});

caso('each anchored step links to its own transaction; a seeded step reads Demo signature and links to the anchor contract', [390, 1440], async (pagina, origen, ancho, motor) => {
  await abrirPedido(pagina, origen);
  await firmarHastaCerrar(pagina);
  const [anclada] = (await firmas(pagina)).ancladas;
  // Signing opens the certificate: its first step links to that transaction.
  const certificado = hoja(pagina).locator('.m2-certificado');
  await certificado.waitFor();
  await abrirPaso(pagina, certificado.locator('.m2-linea-firmas .m2-paso').first(), ancho);
  const ventana = pagina.locator('.m2-ventana:popover-open');
  const enlace = ventana.getByRole('link', { name: 'Anchored on Stellar' });
  await ventana.waitFor();
  await enlace.waitFor();
  assert.equal(await enlace.getAttribute('href'), 'https://stellar.expert/explorer/testnet/tx/' + anclada.tx, 'its own transaction');
  assert.equal(await ventana.getByText('Demo signature').count(), 0, 'the visit’s signature is not a demo signature');
  await captura(pagina, 'registro', 'paso-anclado', ancho, motor);
  // A step not anchored yet says nothing.
  await abrirPaso(pagina, certificado.locator('.m2-linea-firmas .m2-paso').nth(1), ancho);
  assert.equal(await pagina.locator('.m2-ventana:popover-open .m2-anclaje').count(), 0, 'an unsigned step says nothing');
  // The seeded history: a certificate with its three signatures, from before the mock's day.
  const sembrado = estadoInicial().recibos.find(r => r.alumnoId === 'alumno-1' && r.pasos.every(p => p.fecha));
  await abrir(pagina, origen, en('rol=operador&seccion=autorizaciones&detalle=certificado:' + sembrado.id));
  // Under the image of a validated certificate the record is folded: it opens like the person opens it.
  const plegado = hoja(pagina).locator('details.m2-registro-plegado:not([open]) > summary');
  if (await plegado.count()) await plegado.click();
  const linea = hoja(pagina).locator('.m2-linea-firmas li');
  for (let i = 0; i < 3; i++) {
    await abrirPaso(pagina, linea.nth(i).locator('.m2-paso'), ancho);
    const v = pagina.locator('.m2-ventana:popover-open');
    await v.getByText(/^Demo signature/).waitFor();
    assert.match(await v.getByRole('link', { name: 'See the anchor contract' }).getAttribute('href'), /^https:\/\/stellar\.expert\/explorer\/testnet\/contract\/C[A-Z0-9]{55}$/);
    assert.equal(await v.getByRole('link', { name: 'Anchored on Stellar' }).count(), 0);
  }
}, { webkit: false, motivo: 'the step window opens on hover and focus; the WebKit pair of the sheet is in the captures' });

caso('the demo notice is visible on signing screens after the landing, at 390 and 1440', [390, 1440], async (pagina, origen) => {
  await abrir(pagina, origen, en());
  assert.equal(await pagina.locator('[data-aviso-demo]').count(), 0, 'no transaction notice on the landing');
  // Request, certify and validate: each signing sheet carries it once, at its top.
  await abrirPedido(pagina, origen);
  await enPantalla(pagina, hoja(pagina).locator('[data-aviso-demo]'), 'the notice on the request sheet');
  assert.equal(await pagina.locator('[data-aviso-demo]').count(), 1, 'not repeated');
  await pagina.waitForTimeout(800); // the sheet's entrance is over: axe reads the colours at rest
  await sinAxeGrave(pagina, 'the request sheet');
  // Certify: the request signed, accepted and evaluated.
  await firmarHastaCerrar(pagina);
  await abrir(pagina, origen, en('rol=instructor&seccion=alumnos&detalle=alumno:alumno-1'));
  await hoja(pagina).getByRole('button', { name: 'Accept request' }).click();
  for (let i = 0; i < 10; i++) await hoja(pagina).getByRole('button', { name: /^Complete:/ }).click();
  await hoja(pagina).getByRole('button', { name: 'Certify', exact: true }).click();
  await boton(pagina).waitFor();
  await enPantalla(pagina, hoja(pagina).locator('[data-aviso-demo]'), 'the notice on the certify sheet');
  // Validate (its anchoring is A3's; the sheet already says it is a demo).
  const enValidacion = estadoInicial().recibos.find(r => r.pasos[1].fecha && !r.pasos[2].fecha);
  await abrir(pagina, origen, en('rol=jefatura&seccion=validar&detalle=validar:' + enValidacion.id));
  await hoja(pagina).getByRole('button', { name: 'Validate', exact: true }).click();
  await boton(pagina).waitFor();
  await enPantalla(pagina, hoja(pagina).locator('[data-aviso-demo]'), 'the notice on the validate sheet');
});

caso('Restart the tour says what stays on chain and opens a new visit', [390], async (pagina, origen) => {
  await abrirPedido(pagina, origen);
  await firmarHastaCerrar(pagina);
  const antes = await visita(pagina);
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('.m2-pildora summary').click();
  await pagina.locator('.m2-pildora').getByRole('button', { name: 'Restart the tour' }).click();
  const confirmar = pagina.getByRole('dialog', { name: 'Restart the tour' });
  await confirmar.getByText('A new visit opens, with new accounts and new passkeys, and this tour goes back to its start. What you signed stays on the Stellar testnet, and the passkeys you created stay on this device.').waitFor();
  await confirmar.getByRole('button', { name: 'Restart the tour' }).click();
  await confirmar.waitFor({ state: 'detached' });
  await pagina.waitForFunction(() => sessionStorage.getItem('vespi-mining-firmas-1') === null);
  const despues = await visita(pagina);
  assert.ok(antes.wallets.operador, 'there was a wallet');
  assert.ok(!despues || !despues.wallets?.operador || despues.wallets.operador.contractId !== antes.wallets.operador.contractId, 'the new visit has no wallet of the old one');
  await abrir(pagina, origen, en('rol=operador'));
  assert.equal(await pagina.locator('[data-que-sigue]').count(), 0, 'the new visit has nothing signed');
}, { sim: { conLlaves: false } });

caso('a timed request and certification, with the chain simulated', [390], async (pagina, origen) => {
  const t0 = Date.now();
  toques.n = 0;
  await abrirPedido(pagina, origen);
  await firmarHastaCerrar(pagina);
  const pedido = Date.now() - t0;
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('.m2-camino-paso').getByRole('button', { name: 'View as Instructor' }).click();
  await pagina.waitForURL(/rol=instructor/);
  await abrir(pagina, origen, en('rol=instructor&seccion=alumnos&detalle=alumno:alumno-1'));
  await hoja(pagina).getByRole('button', { name: 'Accept request' }).click();
  for (let i = 0; i < 10; i++) await hoja(pagina).getByRole('button', { name: /^Complete:/ }).click();
  await hoja(pagina).getByRole('button', { name: 'Certify', exact: true }).click();
  await boton(pagina).waitFor();
  await firmarHastaCerrar(pagina);
  const total = Date.now() - t0;
  console.log(`     timed: request signed ${(pedido / 1000).toFixed(1)} s; request and certification ${(total / 1000).toFixed(1)} s; ${toques.n} taps on the sign button; passkey simulated, 150 ms per use`);
}, { sim: { conLlaves: false }, webkit: false, motivo: 'one timing is enough' });

// The real chain: Smart Account Kit 0.11.1, a virtual authenticator and Stellar testnet. Two visits at once: each
// creates its wallet (two taps) and anchors its request; the first signs a second request with one tap.
// Three anchors on the demo's receipt_anchor.
caso('a real wallet is created and signs on testnet, in two visits at once', [390], async (_pagina, origenIp, _ancho, _motor, navegador) => {
  // A passkey needs a domain: WebAuthn refuses an IP address as the site («127.0.0.1 is an invalid domain»).
  const origen = origenIp.replace('127.0.0.1', 'localhost');
  const visitas = await Promise.all([0, 1].map(async () => {
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
    const pagina = await contexto.newPage();
    const cdp = await contexto.newCDPSession(pagina);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    const errores = [];
    pagina.on('pageerror', e => errores.push(e.message));
    pagina.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('     [page] ' + m.text().slice(0, 300)); });
    return { contexto, pagina, errores };
  }));
  try {
    const tiempos = await Promise.all(visitas.map(async ({ pagina }) => {
      const t0 = Date.now();
      await abrirPedido(pagina, origen);
      const n = await firmarHastaCerrar(pagina, 180_000);
      return { n, s: (Date.now() - t0) / 1000 };
    }));
    for (const [i, { pagina, errores }] of visitas.entries()) {
      assert.equal(tiempos[i].n, 2, 'visit ' + i + ': two taps the first time');
      const [anclada] = (await firmas(pagina)).ancladas;
      assert.match(anclada.tx, /^[0-9a-f]{64}$/, 'visit ' + i + ' has its transaction');
      const r = await (await fetch('https://soroban-testnet.stellar.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash: anclada.tx } }) })).json();
      assert.equal(r.result.status, 'SUCCESS', 'visit ' + i + ': the anchor transaction is on testnet');
      console.log(`     testnet visit ${i}: wallet ${anclada.signer}, tx ${anclada.tx}, ${tiempos[i].s.toFixed(1)} s, ${tiempos[i].n} taps; page errors: ${errores.length}`);
    }
    assert.notEqual((await firmas(visitas[0].pagina)).ancladas[0].signer, (await firmas(visitas[1].pagina)).ancladas[0].signer, 'two visits, two wallets');
    const { pagina } = visitas[0];
    const t1 = Date.now();
    await abrirPedido(pagina, origen, 'Avanza');
    assert.equal(await firmarHastaCerrar(pagina, 120_000), 1, 'the next signature: one tap');
    const segunda = (await firmas(pagina)).ancladas[1];
    console.log(`     testnet visit 0, second request: tx ${segunda.tx}, ${((Date.now() - t1) / 1000).toFixed(1)} s, 1 tap`);
  } finally { for (const v of visitas) await v.contexto.close(); }
}, { sim: false, red: true, webkit: false, motivo: 'the real passkey needs the virtual authenticator, which only Chromium has' });

// ── Captures of the states of «Firma de un paso» (spec, «Estados por pantalla») ──
// 320 and 1440 in Chromium and the iPhone 13 mini in WebKit, in English; Spanish and the dark theme, one each.
caso('captures: the states of a signature', [320, 1440], async (pagina, origen, ancho, motor) => {
  if (!capturas) return;
  const ponerYAbrir = async (control, programa) => { await abrirPedido(pagina, origen, programa); await sim(pagina, control); };
  // First time, with no passkey yet.
  await ponerYAbrir({});
  await captura(pagina, 'firma', 'primera-vez', ancho, motor);
  // The faucet did not answer.
  await sim(pagina, { grifo: 'falla' });
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').waitFor();
  await captura(pagina, 'firma', 'grifo', ancho, motor);
  // Waiting for the passkey (the device's window is open).
  await sim(pagina, { grifo: 'ok', demoraPasskey: 60_000 });
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="crear"]').waitFor();
  await captura(pagina, 'firma', 'esperando-passkey', ancho, motor);
  await sim(pagina, { demoraPasskey: 150 });
  // Tap to continue (a new page: the passkey window above never closes).
  await ponerYAbrir({});
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="continuar"]').waitFor();
  await captura(pagina, 'firma', 'toca-para-continuar', ancho, motor);
  // Passkey cancelled.
  await sim(pagina, { passkey: 'cancela' });
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').waitFor();
  await captura(pagina, 'firma', 'passkey-cancelada', ancho, motor);
  // Waiting for the network.
  await sim(pagina, { passkey: 'ok', red: 'lenta' });
  await tocar(pagina);
  await pagina.locator('dialog[open] [data-revisar-firma][data-fase="red"]').waitFor();
  await captura(pagina, 'firma', 'esperando-red', ancho, motor);
  if (ancho === 320) {
    await pagina.evaluate(() => { localStorage.setItem('vespi-lang', 'es'); });
    await pagina.evaluate(() => window.dispatchEvent(new Event('vespi-lang-change')));
    await captura(pagina, 'firma', 'esperando-red', ancho, motor, { idioma: 'es' });
    await pagina.evaluate(() => { localStorage.setItem('vespi-lang', 'en'); window.dispatchEvent(new Event('vespi-lang-change')); });
  }
  // The network refused: the step reopens (the 60 s timeout has the same form; its case checks its text).
  await sim(pagina, { red: 'error' });
  await hoja(pagina).getByRole('alert').waitFor();
  await captura(pagina, 'firma', 'red-no-confirmo', ancho, motor);
  // The network dropped after the signature left.
  await sim(pagina, { red: 'corte' });
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').getByText(/connection dropped/).waitFor();
  await captura(pagina, 'firma', 'red-cortada', ancho, motor);
  // Anchored: the sheet says it for a moment before closing.
  await sim(pagina, { red: 'ok' });
  await tocar(pagina);
  if (!(ancho === 1440 && motor !== 'webkit')) {
    await pagina.locator('dialog[open] [data-revisar-firma][data-fase="anclado"]').waitFor();
    await captura(pagina, 'firma', 'anclado', ancho, motor);
  }
  await boton(pagina).waitFor({ state: 'detached' });
  // What's next, on the operator's Home.
  await abrir(pagina, origen, en('rol=operador'));
  await pagina.locator('[data-que-sigue="instructor"]').waitFor();
  await pagina.locator('[data-que-sigue="instructor"]').scrollIntoViewIfNeeded();
  await captura(pagina, 'inicio-operador', 'que-sigue', ancho, motor);
  // No passkeys in this browser.
  await sim(pagina, { passkeys: false });
  await pagina.reload(); await pagina.locator('[data-maqueta-lista]').waitFor();
  await abrirPedido(pagina, origen, 'Avanza');
  await tocar(pagina);
  await hoja(pagina).getByRole('alert').waitFor();
  await captura(pagina, 'firma', 'sin-passkeys', ancho, motor);
  await sim(pagina, { passkeys: true });
  // The sign-in with its notice.
  await pagina.goto(origen + '/' + en());
  await pagina.locator('[data-maqueta-lista]').waitFor();
  await captura(pagina, 'ingreso', 'aviso-demo', ancho, motor);
  if (ancho === 320) {
    await pagina.emulateMedia({ colorScheme: 'dark' });
    await pagina.evaluate(() => { localStorage.setItem('vespi-theme', 'dark'); });
    await abrirPedido(pagina, origen, 'Puedo');
    await captura(pagina, 'firma', 'lista', ancho, motor, { tema: 'oscuro' });
    await pagina.emulateMedia({ colorScheme: 'light' });
    await pagina.evaluate(() => { localStorage.setItem('vespi-theme', 'light'); });
    // Restart the tour.
    await abrir(pagina, origen, en('rol=operador'));
    await pagina.locator('.m2-pildora summary').click();
    await pagina.locator('.m2-pildora').getByRole('button', { name: 'Restart the tour' }).click();
    await pagina.getByRole('dialog', { name: 'Restart the tour' }).waitFor();
    await captura(pagina, 'marco', 'reiniciar', ancho, motor);
  }
}, { sim: { conLlaves: false } });

caso('registry: typing before hydration keeps every character', [320], async (pagina, origen) => {
  let resume;
  const hydration = new Promise(resolve => { resume = resolve; });
  await pagina.route('**/_next/static/**/*.js', async route => { await hydration; await route.continue(); });
  await pagina.goto(origen + '/' + en('verificar=buscar'), { waitUntil: 'commit' });
  const input = pagina.getByLabel('Certificate ID');
  try { await input.pressSequentially('VM-002'); } finally { resume(); }
  await pagina.locator('[data-maqueta-lista]').waitFor();
  assert.equal(await input.inputValue(), 'VM-002');
  await pagina.getByRole('button', { name: 'Verify', exact: true }).click();
  await pagina.locator('.m2-linea-firmas').waitFor();
});

caso('registry: validation signs and explains why a demo certificate has no credential', [320, 1440], async (pagina, origen, width, engine) => {
  await abrir(pagina, origen, en('rol=jefatura&seccion=validar&detalle=validar:certificado-024'));
  await hoja(pagina).getByRole('button', { name: 'Validate', exact: true }).click();
  await tocar(pagina);
  await hoja(pagina).getByText('This demo certificate was signed without issuing a credential.').waitFor({ timeout: 4000 });
  assert.equal((await llamadas(pagina)).firmar, 1);
  assert.equal((await firmas(pagina)).ancladas.filter(a => a.paso === 'validate').length, 1);
  assert.equal(Object.keys((await visita(pagina)).credentials).length, 0);
  await captura(pagina, 'validate', 'demo-without-credential', width, engine);
});

async function requestAndCertify(page, origin, program = 'Más', equipment = 'CAEX serie E') {
  await abrirPedido(page, origin, program, equipment);
  await firmarHastaCerrar(page, 120_000);
  const id = (await firmas(page)).ancladas.filter(a => a.paso === 'request').at(-1).certificationId;
  assert.ok((await visita(page)).requests?.[id]?.commitment, 'the request has a visit commitment');
  await abrir(page, origin, en('rol=instructor&seccion=alumnos&detalle=alumno:alumno-1'));
  await hoja(page).getByRole('button', { name: 'Accept request' }).click();
  for (let i = 0; i < 10; i++) await hoja(page).getByRole('button', { name: /^Complete:/ }).click();
  await hoja(page).getByRole('button', { name: 'Certify', exact: true }).click();
  await firmarHastaCerrar(page, 120_000);
  return id;
}

async function openValidation(page, origin, id) {
  await abrir(page, origin, en('rol=jefatura&seccion=validar&detalle=validar:' + id));
  await hoja(page).getByRole('button', { name: 'Validate', exact: true }).click();
}

async function openRevocation(page, origin, id) {
  await abrir(page, origin, en('rol=jefatura&seccion=validar&detalle=revisar:' + id));
  await hoja(page).getByRole('button', { name: 'Revoke', exact: true }).click();
  await hoja(page).getByLabel('Reason', { exact: true }).fill('The training record was incomplete.');
  await hoja(page).getByRole('button', { name: 'Revoke certification' }).click();
}

caso('registry: one signature issues and the public link follows revocation', [320, 1440], async (page, origin, width, engine, browser) => {
  const id = await requestAndCertify(page, origin);
  await openValidation(page, origin, id);
  const before = (await llamadas(page)).firmar;
  await boton(page).dblclick();
  await hoja(page).getByText('What’s next: the principal opens the period and sets the slots.').waitFor();
  assert.equal((await llamadas(page)).firmar - before, 1);
  const issued = (await visita(page)).credentials[id];
  assert.equal(issued.confirmed, 'issued');
  assert.equal((await visita(page)).leaves.length, 3);
  const publicLink = await hoja(page).getByRole('link', { name: 'Verify certificate' }).getAttribute('href');
  const signed = (await firmas(page)).ancladas.find(a => a.certificationId === id && a.paso === 'validate');
  assert.ok(signed.tx);
  assert.equal(signed.hash, issued.receiptHash);

  const context = await browser.newContext({
    ...(engine === 'webkit' ? devices['iPhone 13 Mini'] : { viewport: { width, height: width > 900 ? 900 : 844 } }),
    locale: 'en-US', colorScheme: 'light',
  });
  try {
    const chain = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('__vespi-sim-cadena')));
    // Share the simulated network's public data with a fresh browser context, without bringing the visit.
    await conCadenaSimulada(context, { conLlaves: false });
    const external = await context.newPage();
    const publish = async () => {
      const { anclados, roots, revoked } = await chain();
      await external.evaluate(data => sessionStorage.setItem('__vespi-sim-cadena', JSON.stringify(data)), { accounts: [], deployed: [], cuentas: [], desplegadas: [], txs: {}, anclados, roots, revoked });
    };
    await abrir(external, origin, en('verificar=buscar'));
    await publish();
    await abrir(external, origin, en(publicLink));
    await external.getByText('Valid on chain', { exact: true }).waitFor({ timeout: 5000 });
    await external.getByText(`Position ${issued.index + 1} in this issuer’s registry`, { exact: true }).waitFor();
    await external.getByText('The certificate details are in the visit that created it.').waitFor();
    await external.getByText('VM-' + id.split('-').at(-1), { exact: true }).waitFor();
    assert.equal(await external.locator('.m2-linea-firmas').count(), 0);
    assert.equal(await visita(external), null);
    assert.equal((await chain()).txs[signed.tx].call.method, 'issue');
    await captura(external, 'verify', 'valid', width, engine);
    const foreign = new URL(origin + '/' + publicLink);
    foreign.searchParams.set('verificar', 'VM-999');
    await abrir(external, origin, en(foreign.search));
    await external.getByText('No record on chain', { exact: true }).waitFor();
    await captura(external, 'verify', 'no-record', width, engine);
    await sim(external, { registryRead: 'offline' });
    await abrir(external, origin, en(publicLink));
    await external.getByText('Could not read the chain', { exact: true }).waitFor();
    await captura(external, 'verify', 'offline', width, engine);
    await sim(external, { registryRead: 'ok' });
    await external.getByRole('button', { name: 'Check again' }).click();
    await external.getByText('Valid on chain', { exact: true }).waitFor();

    await abrir(page, origin, en('rol=jefatura&seccion=validar&detalle=certificado:' + id));
    assert.equal(await hoja(page).getByRole('button', { name: 'Revoke', exact: true }).count(), 0);
    await openRevocation(page, origin, id);
    await captura(page, 'revoke', 'review', width, engine);
    await tocar(page);
    await hoja(page).getByText('Revoked on chain. This certificate’s proof no longer passes.').waitFor();
    const revoked = await visita(page);
    assert.equal(revoked.leaves[issued.index], '0');
    assert.equal(revoked.credentials[id].confirmed, 'revoked');
    assert.equal((await llamadas(page)).firmar - before, 2, 'issue and revoke each sign once');
    assert.equal((await chain()).revoked[signed.signer + '|' + issued.index], true);
    await captura(page, 'revoke', 'confirmed', width, engine);
    await publish();
    await abrir(external, origin, en(publicLink));
    await external.getByText('Revoked on chain', { exact: true }).waitFor();
    await captura(external, 'verify', 'revoked', width, engine);

    await openRevocation(page, origin, 'certificado-002');
    await hoja(page).getByText(/^Revoked in the app\./).waitFor();
    assert.equal((await llamadas(page)).firmar - before, 2, 'a local revocation does not sign');
    await captura(page, 'revoke', 'local-only', width, engine);
    await abrir(page, origin, en('verificar=' + id));
    await page.getByText('The training record was incomplete.', { exact: false }).waitFor();
    assert.equal(await page.locator('.m2-linea-firmas li[data-estado="firmado"]').count(), 3);
    if (width === 320 && capturas) {
      await external.evaluate(() => { localStorage.setItem('vespi-theme', 'dark'); localStorage.setItem('vespi-lang', 'es'); });
      await abrir(external, origin, '?lang=es&' + publicLink.slice(1));
      await external.getByText('Anulado en la cadena', { exact: true }).waitFor();
      await captura(external, 'verify', 'revoked', width, engine, { idioma: 'es', tema: 'oscuro' });
    }
  } finally {
    await context.close();
  }
});

caso('registry: equipment outside the catalog anchors and issues nothing', [320, 1440], async (page, origin, width, engine) => {
  const id = await requestAndCertify(page, origin, 'Más', 'Front-end loader');
  await openValidation(page, origin, id);
  const before = (await llamadas(page)).firmar;
  await tocar(page);
  await hoja(page).getByText('The signature was anchored. The equipment is outside the catalog, so no credential was issued.').waitFor();
  assert.equal((await llamadas(page)).firmar - before, 1);
  assert.equal((await visita(page)).credentials[id], undefined);
  await captura(page, 'validate', 'equipment-outside-catalog', width, engine);
});

caso('registry: a delayed registry offers retry and an incompatible registry offers restart', [320], async (page, origin, width, engine) => {
  const id = await requestAndCertify(page, origin);
  await openValidation(page, origin, id);
  assert.equal(await firmarHastaCerrar(page), 1);
  await openRevocation(page, origin, id);
  const before = (await llamadas(page)).firmar;
  await sim(page, { registryRoot: '01'.repeat(32), registryBehind: true });
  await tocar(page);
  await hoja(page).getByText('The registry is being updated. Try again in a moment.').waitFor();
  await captura(page, 'revoke', 'registry-updating', width, engine);
  assert.equal(await boton(page).innerText(), 'Try again');
  await sim(page, { registryBehind: false });
  await tocar(page);
  await hoja(page).getByText('The registry on Stellar differs from this visit’s record. Restart the tour to continue.').waitFor();
  await captura(page, 'revoke', 'registry-mismatch', width, engine);
  assert.equal((await llamadas(page)).firmar, before, 'both failures happen before signing');
  await hoja(page).getByRole('button', { name: 'Restart the tour' }).click();
  await hoja(page).getByText(/^Confirm the restart/).waitFor();
  await hoja(page).getByRole('button', { name: 'Restart the tour' }).click();
  await hoja(page).waitFor({ state: 'detached' });
  assert.equal((await visita(page))?.credentials[id], undefined);
}, { webkit: false, motivo: 'one capture each of the registry errors' });

caso('registry: real kit on the audit contracts keeps a late revocation through the next issue', [390], async (_page, originIp, _width, _engine, browser) => {
  const contracts = {
    crewGate: 'CDQM4PL7IXY5O5KRFC3MBOM2MELJT5L2GVIJ4IWEOZ6VG3SQZH66EWFY',
    receiptAnchor: 'CCZEXJ6BYXHLLTJBYMKQAWLSECH5S7UEEWWDQFHQKTNACYTPC22PLOG7',
  };
  const { chainConfig } = await import('../src/lib/chain/config.ts');
  const { generateProof, readContext } = await import('../src/lib/chain/proof.ts');
  const { checkOnChain } = await import('../src/lib/chain/zkverify.ts');
  const { groth16 } = await import('snarkjs');
  const cfg = { ...chainConfig(), ...contracts };
  const origin = originIp.replace('127.0.0.1', 'localhost');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  try {
    await context.addInitScript(contracts => { window.__vespiCadenaPrueba = { contracts }; }, contracts);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    let hold = false;
    let hidden;
    let hideUntil = 0;
    await page.route(cfg.rpcUrl + '/**', async route => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
      if (hold && body?.method === 'sendTransaction') {
        hold = false;
        const response = await route.fetch();
        const { result } = await response.json();
        hidden = result?.hash;
        hideUntil = Date.now() + 75_000;
        return route.fulfill({ response });
      }
      if (hidden && body?.method === 'getTransaction' && body.params.hash === hidden && Date.now() < hideUntil) {
        return route.fulfill({ json: { jsonrpc: '2.0', id: body.id, result: { status: 'NOT_FOUND', latestLedger: 1, latestLedgerCloseTime: '0', oldestLedger: 1, oldestLedgerCloseTime: '0' } } });
      }
      await route.continue();
    });
    const id = await requestAndCertify(page, origin);
    await openValidation(page, origin, id);
    assert.equal(await firmarHastaCerrar(page, 120_000), 2, 'the first use creates its passkey, then one touch signs');
    const validation = (await firmas(page)).ancladas.find(a => a.certificationId === id && a.paso === 'validate');
    assert.match(validation.tx, /^[0-9a-f]{64}$/);
    console.log('     audit issue: ' + validation.tx + ' · issuer ' + validation.signer);
    const gate = { gate: 'ramp-1', equipo: 1, mascara: 15, fecha: 20261207 };
    const contextValue = await readContext(cfg, gate);
    // Only the proof witness is read into memory. Account keys and passkeys stay in the browser.
    const witness = await page.evaluate(id => {
      const visit = JSON.parse(sessionStorage.getItem('vespi-mining-visit-1'));
      return { wallets: {}, credentials: { [id]: visit.credentials[id] }, leaves: visit.leaves, pending: [], demoCrew: [] };
    }, id);
    const generated = await generateProof({ certificationId: id, equipo: gate.equipo, mascara: gate.mascara, fechaControl: gate.fecha, contexto: contextValue }, {
      store: { getItem: () => JSON.stringify(witness), removeItem() {}, setItem() {} },
      wasm: fileURLToPath(new URL('../public/zk/vigencia.wasm', import.meta.url)),
      zkey: fileURLToPath(new URL('../public/zk/vigencia_final.zkey', import.meta.url)),
      prove: (input, wasm, zkey) => groth16.fullProve(input, wasm, zkey, undefined, undefined, { singleThread: true }),
    });
    const proof = { ...gate, issuer: validation.signer, proof: generated.proof, nullifier: generated.nullifier };
    assert.equal(await checkOnChain(cfg, proof), true);
    console.log('     audit check before revocation: true');
    const second = await requestAndCertify(page, origin, 'Avanza');
    await openRevocation(page, origin, id);
    hold = true;
    await tocar(page);
    await hoja(page).getByRole('button', { name: 'Check again' }).waitFor({ timeout: 74_000 });
    assert.match(hidden, /^[0-9a-f]{64}$/);
    console.log('     audit revoke with hidden confirmation: ' + hidden);
    await openValidation(page, origin, second);
    assert.equal(await firmarHastaCerrar(page, 120_000), 1);
    const nextValidation = (await firmas(page)).ancladas.find(a => a.certificationId === second && a.paso === 'validate');
    console.log('     audit issue after late revoke: ' + nextValidation.tx);
    assert.equal(await checkOnChain(cfg, proof), false);
    console.log('     audit check after second issue: false');
    await abrir(page, origin, en('rol=jefatura&seccion=validar&detalle=revisar:' + id));
    await hoja(page).getByRole('button', { name: 'Check again' }).click();
    await hoja(page).getByText('Revoked on chain. This certificate’s proof no longer passes.').waitFor();
  } finally {
    await context.close();
  }
}, { sim: false, red: true, webkit: false });

// ── Runner ──────────────────────────────────────────────────────────────────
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
  const nuevo = async (motor, opciones, sim) => {
    const contexto = await motor.newContext(opciones);
    if (sim) await conCadenaSimulada(contexto, sim);
    return contexto;
  };
  for (const c of casos) {
    if (!elegido(c.nombre)) continue;
    if (c.red && !testnet) { console.log('skip · ' + c.nombre + ' — runs with --testnet'); continue; }
    for (const ancho of c.anchos) {
      const contexto = await nuevo(browser, { viewport: { width: ancho, height: ancho > 900 ? 900 : 844 }, isMobile: ancho <= 900, hasTouch: ancho <= 900, colorScheme: 'light', locale: 'en-US' }, c.sim);
      const pagina = await contexto.newPage();
      const t0 = Date.now();
      try { await c.fn(pagina, origen, ancho, 'chromium', browser); console.log(`ok   ${ancho} · ${c.nombre} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
      catch (error) { fallas++; console.log('FALLA ' + ancho + ' · ' + c.nombre + '\n      ' + String(error.message).split('\n').slice(0, 12).join('\n      ')); }
      finally { await contexto.close(); }
    }
  }
  const pares = sinPares ? [] : casos.filter(c => c.anchos.some(a => a <= 900) && elegido(c.nombre) && !c.red);
  for (const c of pares.filter(c => !c.webkit)) console.log('no WebKit pair · ' + c.nombre + ' — ' + c.motivo);
  const safari = pares.filter(c => c.webkit);
  if (safari.length) {
    let motor;
    try { motor = await webkit.launch(); } catch (error) { fallas += safari.length; console.log('FALLA safari · WebKit is not installed: ' + String(error.message).split('\n')[0]); }
    if (motor) {
      for (const c of safari) {
        const contexto = await nuevo(motor, { ...devices['iPhone 13 Mini'], colorScheme: 'light', locale: 'en-US' }, c.sim);
        const pagina = await contexto.newPage();
        try { await c.fn(pagina, origen, 375, 'webkit', motor); console.log('ok   safari · ' + c.nombre); }
        catch (error) { fallas++; console.log('FALLA safari · ' + c.nombre + '\n      ' + String(error.message).split('\n').slice(0, 12).join('\n      ')); }
        finally { await contexto.close(); }
      }
      await motor.close();
    }
  }
  if (capturas) await writeFile(new URL('manifest.json', carpeta), JSON.stringify(manifiesto, null, 2) + '\n');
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
