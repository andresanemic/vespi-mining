import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Account, Address, Keypair, Networks, Operation, StrKey, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
// @ts-expect-error Node runs these TypeScript files directly.
import { handleEscrow } from './handler.ts';
import deployment from '../../../lib/chain/deployment.json' with { type: 'json' };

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
  assert.equal((await handleEscrow(request({ op: 'send', signedXdr: transaction.toXDR() }), options)).status, 400);
  assert.equal(sent, 0);
});

test('the relay rate limit is independent for each client address', async () => {
  let hits = 0;
  const options = { apiKey: 'test-key', fetch: async () => { hits++; return Response.json({}); } };
  const get = (ip: string) => handleEscrow(new Request('http://localhost/api/escrow', {
    method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify({ op: 'get', contractId }),
  }), options);
  for (let i = 0; i < 30; i++) assert.equal((await get('192.0.2.17')).status, 200);
  const limited = await get('192.0.2.17');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await get('192.0.2.18')).status, 200);
  assert.equal(hits, 31);
});

test('only the exact authorized testnet escrow envelope can use the relay', async () => {
  const payer = Keypair.random();
  const admin = Keypair.random().publicKey();
  const escrow = StrKey.encodeContract(Buffer.alloc(32, 12));
  const destination = new Address(escrow).toScAddress();
  const call = new xdr.InvokeContractArgs({ contractAddress: destination, functionName: 'release_funds', args: [
    new Address(payer.publicKey()).toScVal(), new Address(deployment.escrowPlatform).toScVal(),
    xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)]),
  ] });
  const operation = Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(call), auth: [
    new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [],
      }) }),
  ] });
  const makeTx = (sequence: string, networkPassphrase: string) =>
    new TransactionBuilder(new Account(payer.publicKey(), sequence), { fee: '100', networkPassphrase })
      .addOperation(operation).setTimebounds(0, Math.floor(Date.now() / 1000) + 60).build();
  const testnet = makeTx('0', Networks.TESTNET);
  const hash = Buffer.from(testnet.hash()).toString('hex');
  let submitted = 0;
  let built = 0;
  const options = { apiKey: 'test-key', fetch: async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path.includes('/escrows/')) return Response.json({ escrow: { contractId: escrow, network: 'testnet', type: 'multi-release',
      snapshot: { title: 'Monthly crew payment', engagementId: 'month-' + admin, roles: { admin, platform: deployment.escrowPlatform,
        disputeResolvers: [deployment.escrowResolver], releaseSigners: [payer.publicKey()] } } }, events: [], deposits: [] });
    if (path.endsWith('/release-funds')) { built++; return Response.json({ unsignedXdr: testnet.toXDR() }); }
    submitted++;
    return Response.json({ txHash: hash });
  } };
  const operationRequest = { op: 'release', contractId: escrow, principal: payer.publicKey() };
  const unrelated = await handleEscrow(request({ ...operationRequest, principal: Keypair.random().publicKey() }), options);
  assert.equal(unrelated.status, 400);
  assert.equal(built, 0);
  const response = await handleEscrow(request(operationRequest), options);
  assert.equal(response.status, 200);
  const { relayAuthorization, unsignedXdr } = await response.json();
  assert.match(relayAuthorization, /^[0-9a-f]{64}$/);
  const signed = TransactionBuilder.fromXDR(unsignedXdr, Networks.TESTNET);
  signed.sign(payer);
  const mainnet = TransactionBuilder.fromXDR(unsignedXdr, Networks.PUBLIC);
  mainnet.sign(payer);
  const otherSequence = makeTx('1', Networks.TESTNET);
  otherSequence.sign(payer);
  for (const signedXdr of [unsignedXdr, mainnet.toXDR(), otherSequence.toXDR()]) {
    assert.equal((await handleEscrow(request({ op: 'send', signedXdr, relayAuthorization }), options)).status, 400);
  }
  assert.equal(submitted, 0);
  const sent = await handleEscrow(request({ op: 'send', signedXdr: signed.toXDR(), relayAuthorization }), options);
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { hash });
  assert.equal(submitted, 1);
});
