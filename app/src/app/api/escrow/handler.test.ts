import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Account, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
// @ts-expect-error Node runs these TypeScript files directly.
import { handleEscrow } from './handler.ts';

const contractId = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const request = (body: object) => new Request('http://localhost/api/escrow', { method: 'POST', body: JSON.stringify(body) });

test('rejects any op outside the five', async () => {
  for (const op of ['approve', 'update', 'constructor', '__proto__', '', null]) {
    const res = await handleEscrow(request({ op }), { apiKey: 'test-key' });
    assert.equal(res.status, 400);
  }
});

test('never calls a host other than the official one', async () => {
  const hits: { origin: string; redirect?: RequestRedirect }[] = [];
  const res = await handleEscrow(request({ op: 'get', contractId, url: 'https://example.invalid' }), {
    apiKey: 'test-key', fetch: async (input, init) => {
      hits.push({ origin: new URL(String(input)).origin, redirect: init?.redirect });
      return Response.json({}, { status: 307, headers: { location: 'https://example.invalid' } });
    },
  });
  assert.deepEqual(hits, [{ origin: 'https://beta.api.trustlesswork.com', redirect: 'error' }]);
  assert.equal(res.status, 502);
});

test('no response contains the key', async () => {
  const apiKey = process.env.TRUSTLESS_WORK_API_KEY_V2 || 'a-test-key-without-real-access';
  for (const status of [200, 401]) {
    const res = await handleEscrow(request({ op: 'get', contractId }), {
      apiKey, fetch: async () => Response.json({ detail: apiKey }, { status }),
    });
    assert.equal((await res.text()).includes(apiKey), false);
    assert.equal(res.status, 502);
  }
});

test('send refuses an unsigned envelope before contacting Trustless Work', async () => {
  const key = Keypair.random();
  const transaction = new TransactionBuilder(new Account(key.publicKey(), '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.manageData({ name: 'test', value: 'test' })).setTimeout(30).build();
  let sent = 0;
  const options = {
    apiKey: 'test-key', fetch: async () => { sent++; return Response.json({ txHash: '0'.repeat(64) }); },
  };
  const res = await handleEscrow(request({ op: 'send', signedXdr: transaction.toXDR() }), options);
  assert.equal(res.status, 400);
  assert.equal(sent, 0);
  transaction.sign(key);
  assert.deepEqual(await (await handleEscrow(request({ op: 'send', signedXdr: transaction.toXDR() }), options)).json(), { hash: '0'.repeat(64) });
  assert.equal(sent, 1);
});
