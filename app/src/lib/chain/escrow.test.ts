import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Networks } from '@stellar/stellar-sdk';
// @ts-expect-error Node runs these TypeScript files directly.
import { chainConfig } from './config.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { escrowApi, stellarPayments } from './escrow.ts';
import type { VisitStore } from './visit';

const unusedStore: VisitStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test('payment operations refuse a non-testnet network before making any calls', () => {
  assert.throws(() => stellarPayments({ ...chainConfig(), networkPassphrase: Networks.PUBLIC }, unusedStore), /testnet only/);
});

test('a visit without an approved month cannot build a release transaction', async () => {
  let builds = 0;
  const payments = stellarPayments(chainConfig(), unusedStore, { api: async () => { builds++; return { unsignedXdr: '', relayAuthorization: '' }; } });
  await assert.rejects(payments.release(), /Create the month/);
  assert.equal(builds, 0);
});

test('the browser sends the signed envelope and its authorization to the local route and reports a refusal', async t => {
  const requests: { url: string; method?: string; body?: BodyInit | null }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    requests.push({ url, method: init?.method, body: init?.body });
    return new Response(null, { status: 502 });
  });
  await assert.rejects(escrowApi({ op: 'send', signedXdr: 'signed-envelope', relayAuthorization: 'relay-authorization' }), /could not send \(HTTP 502\)/);
  assert.deepEqual(requests, [{ url: '/api/escrow', method: 'POST', body: JSON.stringify({ op: 'send', signedXdr: 'signed-envelope', relayAuthorization: 'relay-authorization' }) }]);
});
