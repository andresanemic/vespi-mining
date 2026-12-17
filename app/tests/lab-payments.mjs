// Run against the local app. Every external request is blocked.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.VESPI_TEST_URL ?? 'http://127.0.0.1:3197';
const browser = await chromium.launch();
const crew = ['Simón Pradocobre', 'Lina Cordaluna', 'Eliana Brumaclara'];
const id = 'certificado-002';
const credential = {
  certificationId: id, secret: '1', commitment: '2', salt: '3',
  equipo: 1, programa: 1, desde: 20260101, hasta: 20271207, receiptHash: 'ab'.repeat(32),
  index: 0, confirmed: 'issued',
};
const month = {
  step: 'done', escrow: 'fixture-escrow', periodId: 'ab'.repeat(32), cupos: 3, equipo: 1, mascara: 15,
  handed: [], counted: 2, approved: false, released: false, countedBy: ['demo-crew-1', 'demo-crew-2'],
  issuer: 'fixture-issuer', operatorId: id,
};
const visit = {
  wallets: { jefatura: { contractId: 'fixture-issuer', credentialId: 'fixture' } },
  credentials: { [id]: credential },
  demoCrew: [{ ...credential, certificationId: 'demo-crew-1', programa: 0 }, { ...credential, certificationId: 'demo-crew-2' }],
  leaves: [], pending: [],
};
async function pageFor(fixture, width = 320) {
  const page = await browser.newPage({ viewport: { width, height: 780 } });
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await page.addInitScript(data => sessionStorage.setItem('vespi-mining-visit-1', JSON.stringify(data)), fixture);
  return page;
}
async function open(page, search) {
  await page.goto(origin + '/?' + search);
  await page.locator('[data-maqueta-lista]').waitFor({ timeout: 60_000 });
}
async function privateView(page) {
  const main = page.getByRole('main');
  for (const token of [...crew, id, credential.receiptHash]) {
    assert.equal((await main.innerText()).includes(token), false, token + ' exposed to the principal');
  }
  assert.equal(await main.locator('[data-aviso-demo]').count(), 1);
  assert.equal(await main.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
}
try {
  const before = await pageFor({ ...visit, wallets: {}, credentials: {} });
  await open(before, 'lang=en&rol=mandante&seccion=pagos');
  await before.getByRole('button', { name: 'View as Operator' }).waitFor();
  assert.equal(await before.getByRole('button', { name: 'Set crew slots' }).count(), 0);
  await privateView(before);
  await before.close();

  const setup = await pageFor(visit);
  await open(setup, 'lang=en&rol=mandante&seccion=pagos');
  await setup.getByRole('button', { name: 'Set crew slots' }).click();
  const form = setup.getByRole('dialog');
  await form.getByLabel('Equipment').selectOption('2');
  await form.getByLabel('Number of slots').fill('3');
  await form.getByLabel('Puedo').check();
  await form.getByRole('button', { name: 'Create and fund the month' }).click();
  await form.getByRole('alert').getByText(/cannot cover this equipment/).waitFor();
  await form.getByLabel('Equipment').selectOption('1');
  await form.getByLabel('Number of slots').fill('4');
  await form.getByRole('button', { name: 'Create and fund the month' }).click();
  await form.getByRole('alert').getByText(/not enough eligible crew/).waitFor();
  assert.equal(await setup.evaluate(() => JSON.parse(sessionStorage.getItem('vespi-mining-visit-1')).month), undefined);
  await setup.close();

  const during = await pageFor({ ...visit, month });
  await open(during, 'lang=es&rol=contratista&seccion=dotacion');
  const roster = during.locator('.payment-roster li');
  assert.deepEqual(await roster.locator('strong').allTextContents(), crew);
  assert.deepEqual(await roster.locator(':scope > span:last-child').allTextContents(), ['Envió', 'Envió', 'Falta']);
  await during.getByRole('button', { name: 'Enviar pruebas' }).waitFor();
  await during.close();

  const otherId = 'certificado-003';
  const other = await pageFor({ ...visit, month: { ...month, operatorId: otherId, counted: 1, countedBy: [otherId] } });
  await open(other, 'lang=es&rol=contratista&seccion=dotacion');
  const selected = other.locator('.payment-roster li[data-proof-sent]');
  await selected.getByText('Simón Pradocobre', { exact: true }).waitFor();
  assert.equal(await selected.count(), 1, 'only the certificate holder is marked sent');
  await other.close();

  const approved = await pageFor({ ...visit, month: { ...month, counted: 3, approved: true } }, 1440);
  await open(approved, 'lang=en&rol=mandante');
  await privateView(approved);
  await approved.getByRole('button', { name: 'See payments' }).click();
  await approved.getByRole('button', { name: 'Release 100 XLM' }).waitFor();
  assert.match(await approved.getByRole('link', { name: 'View escrow on Trustless Work' }).getAttribute('href'), /fixture-escrow\?network=testnet$/);
  await privateView(approved);
  await approved.close();

  const counted = await pageFor({ ...visit, month: { ...month, counted: 3, countedBy: [...month.countedBy, id] } });
  await open(counted, 'lang=en&rol=operador&seccion=autorizaciones&detalle=proof:' + id);
  await counted.locator('[data-proof-state="counted"]').waitFor({ state: 'attached' });
  await counted.locator('[data-proof-moment]').waitFor();
  await counted.close();
  console.log('Payment screens: prerequisite, coverage, ordered crew, principal privacy, release gate, and counted operator proof passed.');
} finally {
  await browser.close();
}
