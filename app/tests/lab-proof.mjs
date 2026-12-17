// Run against a local app with VESPI_TEST_URL. CAP_DIR optionally records the proof screens.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium, devices, webkit } from 'playwright';
import { conCadenaSimulada } from './cadena-simulada.mjs';
import { estadoInicial } from '../src/lib/lab/v2/estado.ts';
import { leafOfCredential } from '../src/lib/chain/credential.ts';
import { buildTree } from '../src/lib/chain/tree.ts';
import vector from '../src/lib/chain/vectors/vigencia.json' with { type: 'json' };

const origin = process.env.VESPI_TEST_URL ?? 'http://127.0.0.1:3194';
const authorization = '/?lang=en&rol=operador&seccion=autorizaciones';
const id = 'certificado-002';
const proofUrl = authorization + '&detalle=proof:' + id;
const capDir = process.env.CAP_DIR;
const manifest = [];
const ctxFixture = { ...vector.cases[0], ms: 0 };
const period = {
  periodId: vector.periodIdHex, certificationId: id, equipo: 1, mascara: 15, fecha: 20261207, deadline: '2026-12-31',
};
const credential = {
  certificationId: id, secret: vector.credentials[0].secreto, commitment: vector.credentials[0].commitment,
  salt: vector.credentials[0].sal, equipo: 1, programa: 1, desde: 20260101, hasta: 20271207,
  receiptHash: 'ab'.repeat(32), index: 0, confirmed: 'issued',
};
const proofSheet = page => page.locator('dialog[open]');
const state = (page, value) => proofSheet(page).locator(`[data-proof-state="${value}"]`);

async function accessibility(page) {
  const audit = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa']).analyze();
  assert.deepEqual(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(node => node.target) })), []);
}

async function open(page, url = proofUrl) {
  await page.goto(origin + url);
  await page.locator('[data-maqueta-lista]').waitFor({ timeout: 60_000 });
}

async function snap(page, status, profile) {
  if (!capDir) return;
  const locator = state(page, status);
  await locator.waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await proofSheet(page).evaluate(sheet => sheet.scrollWidth > sheet.clientWidth + 1), false, `Horizontal overflow in ${status}`);
  const file = `proof-${status}-${profile.motor}-${profile.ancho}-${profile.idioma}-${profile.tema}.png`;
  await page.screenshot({ path: join(capDir, file), animations: 'disabled' });
  manifest.push({ pantalla: 'private proof', estado: status, archivo: file, ...profile });
}

async function fixturePage(engine, profile, options = {}) {
  const leaves = options.realProver ? [leafOfCredential(credential)] : vector.tree.leaves;
  const root = options.realProver ? buildTree(leaves.map(BigInt)).root.toString(16).padStart(64, '0') : vector.tree.rootHex;
  const mobile = profile.motor === 'webkit';
  const context = await engine.newContext({
    ...(mobile ? devices['iPhone 13 Mini'] : {
      viewport: { width: profile.ancho, height: profile.ancho === 320 ? 844 : 900 },
      isMobile: profile.ancho === 320, hasTouch: profile.ancho === 320,
    }),
    colorScheme: profile.tema === 'dark' ? 'dark' : 'light',
    reducedMotion: options.motion ?? 'reduce',
  });
  await conCadenaSimulada(context, { conLlaves: true, control: {
    registryRoot: options.root ?? root,
    ...(options.network ? { registryRead: 'offline' } : {}),
  } });
  const page = await context.newPage();
  const mock = options.expired ? estadoInicial() : null;
  if (mock) mock.pases.find(p => p.reciboId === id).vence = '2026-12-01';
  await page.addInitScript(({ credential, leaves, output, request, options, contextValue, mock, theme }) => {
    const key = 'vespi-mining-visit-1';
    const visit = JSON.parse(sessionStorage.getItem(key) ?? '{"credentials":{},"wallets":{},"demoCrew":[],"pending":[]}');
    visit.wallets.jefatura ??= { contractId: 'audit-test-issuer', credentialId: 'test' };
    if (!options.seeded) visit.credentials[credential.certificationId] = {
      ...credential, confirmed: options.revoked ? 'revoked' : 'issued',
    };
    visit.leaves = leaves;
    sessionStorage.setItem(key, JSON.stringify(visit));
    if (mock) sessionStorage.setItem('vespi-mineria-v2-1', JSON.stringify(mock));
    if (theme === 'dark') localStorage.setItem('vespi-theme', 'dark');
    window.__vespiProofTest = {
      request: options.noRequest ? undefined : { ...request, ...options.request },
      readContext: () => new Promise(resolve => { window.releasePreparing = () => resolve(BigInt(contextValue)); }),
      generate: options.realProver ? undefined : () => new Promise((resolve, reject) => {
        window.releaseGenerating = () => options.failure ? reject(new Error('prover unavailable')) : resolve(output);
      }),
    };
  }, {
    credential, leaves, output: {
      proof: ctxFixture.proof, publicSignals: ctxFixture.publicSignals, nullifier: ctxFixture.nullifier, root: ctxFixture.root, ms: 0,
  }, request: period, options, contextValue: vector.contexts.period, mock, theme: profile.tema,
  });
  return { context, page };
}

async function generate(page, profile) {
  const sheet = proofSheet(page);
  const button = sheet.getByRole('button', { name: 'Generate proof', exact: true });
  for (const title of ['Shown', 'Stays with you']) {
    const group = sheet.getByRole('heading', { name: title });
    assert.equal(await group.isVisible(), true);
    assert.equal(await group.evaluate((el, button) => !!(el.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING), await button.elementHandle()), true);
  }
  await button.click();
  await state(page, 'preparing').waitFor();
  if (profile) await snap(page, 'preparing', profile);
  await page.waitForFunction(() => typeof window.releasePreparing === 'function');
  await page.evaluate(() => window.releasePreparing());
  await state(page, 'generating').waitFor();
  if (profile) await snap(page, 'generating', profile);
  await page.evaluate(() => window.releaseGenerating());
}

async function simulated(engine, profile) {
  for (const [status, options] of [
    ['no-credential', { seeded: true }], ['no-request', { noRequest: true }],
    ['expired', { expired: true }], ['revoked', { revoked: true }],
    ['waiting', { request: { status: { state: 'waiting', since: Date.now() } } }],
    ['counted', { request: { status: { state: 'counted' } } }],
    ['rejected', { request: { status: { state: 'rejected' } } }],
  ]) {
    const { context, page } = await fixturePage(engine, profile, options);
    try {
      await open(page);
      await state(page, status).waitFor({ state: 'attached' });
      const moment = proofSheet(page).locator('[data-proof-moment]');
      assert.equal(await moment.count(), status === 'counted' ? 1 : 0);
      if (status === 'counted') assert.equal(await moment.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      if (status === 'no-request') assert.equal(await proofSheet(page).getByRole('button', { name: 'Generate proof', exact: true }).count(), 0);
      await snap(page, status, profile);
    } finally { await context.close(); }
  }

  const flow = await fixturePage(engine, profile);
  try {
    const { page } = flow;
    await open(page, '/?lang=en&rol=operador');
    await page.locator('.m2-camino-paso').getByRole('button', { name: 'Prove without showing' }).click();
    await page.waitForURL(/seccion=autorizaciones/);
    if (profile.ancho === 320) await accessibility(page);
    await snap(page, 'requested', profile);
    await generate(page, profile);
    await state(page, 'ready').waitFor({ timeout: 30_000 });
    assert.equal(await page.evaluate(id => JSON.parse(sessionStorage.getItem('vespi-mining-visit-1')).presentations?.[id], period.periodId), undefined);
    await snap(page, 'ready', profile);
    await proofSheet(page).getByRole('button', { name: 'Hand to the contractor' }).click();
    await state(page, 'handed').waitFor();
    const hand = await page.evaluate(id => JSON.parse(sessionStorage.getItem('vespi-mining-visit-1')).presentations[id], period.periodId);
    assert.deepEqual(Object.keys(hand).sort(), ['at', 'certificationId', 'nullifier', 'presentedRoot', 'proof', 'publicSignals']);
    assert.equal(hand.nullifier, ctxFixture.nullifier);
    await snap(page, 'handed', profile);
    await page.reload();
    await state(page, 'handed').waitFor();
  } finally { await flow.context.close(); }

  for (const [status, options] of [['device', { failure: true }], ['registry-updated', {}]]) {
    const { context, page } = await fixturePage(engine, profile, options);
    try {
      await open(page);
      await generate(page);
      if (status === 'registry-updated') {
        await state(page, 'ready').waitFor({ timeout: 30_000 });
        await page.evaluate(() => { window.__vespiSim.registryRoot = '01'.repeat(32); });
        await proofSheet(page).getByRole('button', { name: 'Hand to the contractor' }).click();
        await proofSheet(page).getByRole('button', { name: 'Generate again' }).waitFor();
        assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mining-visit-1')).presentations), undefined);
      }
      await state(page, status).waitFor();
      await snap(page, status, profile);
    } finally { await context.close(); }
  }
  console.log(`PASS simulated proof sheet · ${profile.ancho}px · 14 specified states`);
}

async function mismatch(engine, profile) {
  const { context, page } = await fixturePage(engine, profile, { request: { equipo: 2 } });
  try {
    await open(page);
    await generate(page);
    const settled = proofSheet(page).locator('[data-proof-state="ready"], [data-proof-state="rejected"]');
    await settled.waitFor({ timeout: 30_000 });
    assert.equal(await settled.getAttribute('data-proof-state'), 'rejected', 'Reject proof for equipment other than the period requests');
    assert.equal(await proofSheet(page).getByRole('button', { name: 'Hand to the contractor' }).count(), 0);
    console.log('PASS expected-equipment mismatch is rejected before handoff');
  } finally { await context.close(); }
}

async function corruptArtifact(engine, profile) {
  const { context, page } = await fixturePage(engine, profile, { realProver: true });
  try {
    await page.route('**/zk/vigencia.wasm', route => route.fulfill({
      contentType: 'application/wasm', body: 'not a valid wasm module',
    }));
    await open(page);
    await proofSheet(page).getByRole('button', { name: 'Generate proof', exact: true }).click();
    await page.waitForFunction(() => typeof window.releasePreparing === 'function');
    await page.evaluate(() => window.releasePreparing());
    const settled = proofSheet(page).locator('[data-proof-state]:not([data-proof-state="requested"]):not([data-proof-state="preparing"]):not([data-proof-state="generating"])');
    await settled.waitFor({ timeout: 30_000 });
    assert.equal(await settled.getAttribute('data-proof-state'), 'download', await settled.innerText());
    await proofSheet(page).getByRole('button', { name: 'Try again' }).waitFor();
    console.log('PASS malformed artifact is handled with the real prover');
  } finally { await context.close(); }
}

async function restartTour(engine, profile) {
  const { context, page } = await fixturePage(engine, profile, { root: '' });
  try {
    await open(page);
    const sheet = proofSheet(page);
    await sheet.getByRole('button', { name: 'Generate proof', exact: true }).click();
    const restart = sheet.getByRole('button', { name: 'Restart the tour', exact: true });
    await restart.click();
    await sheet.getByText(/^Confirm the restart/).waitFor();
    await restart.click();
    await sheet.waitFor({ state: 'detached' });
    console.log('PASS registry mismatch offers a confirmed restart');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
const small = { ancho: 320, motor: 'chromium', idioma: 'en', tema: 'light' };
try {
  if (process.argv.includes('--artifact-only')) {
    await corruptArtifact(browser, small);
  } else if (process.argv.includes('--mismatch-only')) {
    await mismatch(browser, small);
  } else {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 } });
    await open(page, authorization);
    const links = page.locator('[data-open-proof]');
    assert.ok(await links.count(), 'A current authorization opens a private proof sheet');
    await links.first().click();
    const sheet = page.getByRole('dialog', { name: 'Prove without showing' });
    await sheet.getByText('Shown', { exact: true }).waitFor();
    await sheet.getByText('Stays with you', { exact: true }).waitFor();
    await sheet.getByText('This certificate has no credential on Stellar.', { exact: true }).waitFor();
    assert.equal(await sheet.getByRole('button', { name: 'Generate proof', exact: true }).count(), 0);
    console.log('PASS seeded authorization explains what can be shared and why it cannot generate');
    await page.close();
    if (capDir) await mkdir(capDir, { recursive: true });
    await mismatch(browser, small);
    await corruptArtifact(browser, small);
    await restartTour(browser, small);
    await simulated(browser, small);
    await simulated(browser, { ...small, ancho: 1440 });
    const safari = await webkit.launch();
    try {
      const profile = { ...small, ancho: devices['iPhone 13 Mini'].viewport.width, motor: 'webkit', dispositivo: 'iPhone 13 Mini' };
      const { context, page } = await fixturePage(safari, profile, { motion: 'no-preference', request: { status: { state: 'counted' } } });
      try {
        await open(page);
        await state(page, 'counted').waitFor({ state: 'attached' });
        assert.notEqual(await page.locator('[data-proof-moment] img').evaluate(el => getComputedStyle(el).animationName), 'none');
        await snap(page, 'counted', profile);
      } finally { await context.close(); }
    } finally { await safari.close(); }
    const alternate = { ...small, idioma: 'es', tema: 'dark' };
    const { context, page: es } = await fixturePage(browser, alternate);
    try {
      await open(es, proofUrl.replace('lang=en', 'lang=es'));
      await proofSheet(es).getByRole('heading', { name: 'Se queda contigo' }).waitFor();
      await proofSheet(es).getByRole('button', { name: 'Generar prueba', exact: true }).waitFor();
      await accessibility(es);
      await snap(es, 'requested', alternate);
    } finally { await context.close(); }
    if (capDir) await writeFile(join(capDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
