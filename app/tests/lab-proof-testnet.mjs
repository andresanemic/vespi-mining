// Each run uses the audit contracts and fresh testnet wallets. --payment also exercises the escrow and revocation.
import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';

const origin = (process.env.VESPI_TEST_URL ?? 'http://localhost:3194').replace('127.0.0.1', 'localhost');
const contracts = {
  crewGate: 'CDQM4PL7IXY5O5KRFC3MBOM2MELJT5L2GVIJ4IWEOZ6VG3SQZH66EWFY',
  receiptAnchor: 'CCZEXJ6BYXHLLTJBYMKQAWLSECH5S7UEEWWDQFHQKTNACYTPC22PLOG7',
};
const visitKey = 'vespi-mining-visit-1';
const mockKey = 'vespi-mineria-v2-1';
const sheet = page => page.locator('dialog[open]');

async function open(page, query) {
  await page.goto(origin + '/?lang=en&' + query);
  await page.locator('[data-maqueta-lista]').waitFor({ timeout: 60_000 });
}

async function sign(page) {
  const anchored = () => JSON.parse(sessionStorage.getItem('vespi-mining-firmas-1') ?? '{}').ancladas?.length ?? 0;
  const previous = await page.evaluate(anchored);
  const button = sheet(page).locator('[data-revisar-firma]');
  await button.waitFor();
  await button.click();
  const next = page.locator('dialog[open] [data-revisar-firma][data-fase="continuar"]');
  await next.or(sheet(page).locator('[role="alert"]')).first().waitFor({ timeout: 120_000 }).catch(error => {
    throw new Error('The passkey could not finish: ' + error.message);
  });
  assert.ok(await next.isVisible(), await sheet(page).innerText());
  await next.click();
  await page.waitForFunction(previous => (JSON.parse(sessionStorage.getItem('vespi-mining-firmas-1') ?? '{}').ancladas?.length ?? 0) > previous,
    previous, { timeout: 120_000 });
}

async function issue(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } });
  await open(page, 'rol=operador&seccion=instruccion');
  await page.getByRole('button', { name: 'Request evaluation' }).first().click();
  await page.getByLabel('Program', { exact: true }).selectOption('Más');
  await page.getByLabel('Equipment', { exact: true }).fill('CAEX serie E');
  await page.getByLabel('Topic', { exact: true }).fill('Equipment evaluation');
  await page.getByRole('button', { name: 'Review before signing' }).click();
  await sign(page);
  const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mining-firmas-1')).ancladas.at(-1).certificationId);
  await open(page, 'rol=instructor&seccion=alumnos&detalle=alumno:alumno-1');
  await sheet(page).getByRole('button', { name: 'Accept request' }).click();
  for (let i = 0; i < 10; i++) await sheet(page).getByRole('button', { name: /^Complete:/ }).click();
  await sheet(page).getByRole('button', { name: 'Certify', exact: true }).click();
  await sign(page);
  await open(page, 'rol=jefatura&seccion=validar&detalle=validar:' + id);
  const validate = sheet(page).getByRole('button', { name: 'Validate', exact: true });
  await validate.waitFor({ timeout: 15_000 }).catch(async error => {
    throw new Error('Validation did not open: ' + await page.locator('dialog[open]').allInnerTexts(), { cause: error });
  });
  await validate.click();
  await sign(page);
  const issued = await page.evaluate(([key, id]) => ({
    credential: JSON.parse(sessionStorage.getItem(key)).credentials[id]?.confirmed,
    tx: JSON.parse(sessionStorage.getItem('vespi-mining-firmas-1')).ancladas.find(item => item.paso === 'validate' && item.certificationId === id)?.tx,
  }), [visitKey, id]);
  assert.equal(issued.credential, 'issued');
  assert.match(issued.tx, /^[a-f0-9]{64}$/);
  console.log('Audit credential issued · ' + issued.tx);
  return id;
}

async function check(page, id, engine) {
  await open(page, 'rol=operador&seccion=autorizaciones&detalle=proof:' + id);
  await sheet(page).getByRole('button', { name: 'Prove for the transport ramp' }).click();
  const requests = [];
  const collect = request => requests.push({
    method: request.method(), url: request.url(), body: request.postData() ?? '', headers: request.headers(),
  });
  page.on('request', collect);
  await sheet(page).getByRole('button', { name: 'Generate proof', exact: true }).click();
  const confirmation = sheet(page).locator('[data-proof-state]:not([data-proof-state="requested"]):not([data-proof-state="preparing"]):not([data-proof-state="generating"])');
  await confirmation.waitFor({ timeout: 120_000 });
  page.off('request', collect);
  assert.equal(await confirmation.getAttribute('data-proof-state'), 'gate-ready', await confirmation.innerText());
  const sensitive = await page.evaluate(([key, id]) => {
    const visit = JSON.parse(sessionStorage.getItem(key));
    const credential = visit.credentials[id];
    return [credential.secret, credential.salt, credential.receiptHash, ...visit.leaves].flatMap(value => {
      if (!value || value.length < 20) return [];
      const hex = /^[0-9]+$/.test(value) ? BigInt(value).toString(16) : value;
      return [value, hex];
    });
  }, [visitKey, id]);
  for (const request of requests) {
    const wire = JSON.stringify(request);
    assert.ok(!sensitive.some(value => wire.includes(value)), 'No credential material is in a request');
    assert.doesNotMatch(wire, /secreto|hashRecibo|pathBits|siblings|vigenteDesde|vigenteHasta/);
    if (request.method === 'POST') {
      const rpc = JSON.parse(request.body);
      assert.equal(rpc.method, 'simulateTransaction');
      const envelope = Buffer.from(rpc.params.transaction, 'base64');
      const decoded = envelope.toString('hex') + envelope.toString('utf8');
      assert.ok(!sensitive.some(value => decoded.includes(value)), 'No credential material is inside the transaction envelope');
    }
  }
  assert.ok(requests.some(request => request.url.endsWith('/zk/vigencia.wasm')));
  assert.ok(requests.some(request => request.url.endsWith('/zk/vigencia_final.zkey')));
  console.log(`PASS ${engine} · ${await confirmation.getAttribute('data-proof-ms')} ms · kernel and audit contract · ${requests.length} requests checked`);
}

async function payAndRevoke(page, id) {
  const monthOf = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).month, visitKey);
  await open(page, 'rol=mandante&seccion=pagos');
  await page.getByRole('button', { name: 'Set crew slots' }).click();
  await sheet(page).getByRole('combobox').selectOption('1');
  await sheet(page).getByLabel('Number of slots').fill('3');
  for (const checkbox of await sheet(page).getByRole('checkbox').all()) await checkbox.check();
  await sheet(page).getByRole('button', { name: 'Create and fund the month' }).click();
  await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key))?.month?.step === 'done',
    visitKey, { timeout: 150_000 }).catch(async error => {
      throw new Error('Testnet escrow did not open: ' + await sheet(page).innerText(), { cause: error });
    });
  assert.equal((await monthOf()).counted, 2);

  await open(page, 'rol=operador&seccion=autorizaciones&detalle=proof:' + id);
  await sheet(page).getByRole('button', { name: 'Generate proof', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Hand to the contractor' }).click({ timeout: 60_000 });
  await sheet(page).getByText(/You handed your proof/).waitFor();

  await open(page, 'rol=contratista&seccion=dotacion');
  await page.getByRole('button', { name: 'Send proofs' }).click();
  await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key))?.month?.approved === true,
    visitKey, { timeout: 120_000 });
  assert.equal((await monthOf()).counted, 3);

  await open(page, 'rol=mandante&seccion=pagos');
  await page.getByRole('button', { name: 'Release 100 XLM' }).click();
  await page.getByText('The December payment was released.').waitFor({ timeout: 120_000 });
  const { releaseTx, released } = await monthOf();
  assert.equal(released, true);
  assert.match(releaseTx, /^[a-f0-9]{64}$/);
  console.log('Audit escrow released 100 testnet XLM · ' + releaseTx);

  await open(page, 'rol=jefatura&seccion=validar&detalle=revisar:' + id);
  await sheet(page).getByRole('button', { name: 'Revoke', exact: true }).click();
  await sheet(page).getByLabel('Reason', { exact: true }).fill('Testnet workflow check.');
  await sheet(page).getByRole('button', { name: 'Revoke certification' }).click();
  await sheet(page).locator('[data-revisar-firma]').click();
  await sheet(page).getByText('Revoked on chain. This certificate’s proof no longer passes.').waitFor({ timeout: 120_000 });
  await open(page, 'rol=operador&seccion=autorizaciones&detalle=proof:' + id);
  await sheet(page).locator('[data-proof-state="revoked"]').waitFor({ state: 'attached' });
  console.log('Audit credential revoked · proof is no longer available');
}

const chrome = await chromium.launch();
try {
  const context = await chrome.newContext();
  await context.addInitScript(contracts => { window.__vespiCadenaPrueba = { contracts }; }, contracts);
  const page = await context.newPage();
  const id = await issue(page);
  await check(page, id, 'Chromium');
  // Transfer just the public issuer, credential witness and mock view into the second browser.
  const fixture = await page.evaluate(([visitKey, mockKey, id]) => {
    const { credentials, demoCrew, leaves, wallets } = JSON.parse(sessionStorage.getItem(visitKey));
    return {
      [mockKey]: sessionStorage.getItem(mockKey),
      [visitKey]: JSON.stringify({
        credentials: { [id]: credentials[id] }, demoCrew, leaves, pending: [],
        wallets: { jefatura: { contractId: wallets.jefatura.contractId, credentialId: 'audit' } },
      }),
    };
  }, [visitKey, mockKey, id]);
  if (process.argv.includes('--payment')) {
    await payAndRevoke(page, id);
  } else {
    const safari = await webkit.launch();
    try {
      // Windows' Playwright WebKit cannot validate the audit endpoint's certificate in this runner.
      const mobile = await safari.newContext({ ...devices['iPhone 13 Mini'], ignoreHTTPSErrors: true });
      await mobile.addInitScript(({ fixture, contracts }) => {
        window.__vespiCadenaPrueba = { contracts };
        for (const [key, value] of Object.entries(fixture)) sessionStorage.setItem(key, value);
      }, { fixture, contracts });
      await check(await mobile.newPage(), id, 'WebKit iPhone 13 mini');
    } finally { await safari.close(); }
  }
} finally { await chrome.close(); }
