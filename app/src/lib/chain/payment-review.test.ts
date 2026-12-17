import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { Account, Address, Keypair, Networks, Operation, StrKey, TransactionBuilder, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
// @ts-expect-error Node runs these TypeScript files directly.
import { chainConfig } from './config.ts';
import deployment from './deployment.json' with { type: 'json' };
// @ts-expect-error Node runs these TypeScript files directly.
import { stellarPayments } from './escrow.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { crewPayments, type CrewNetwork } from './crew.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, planIssue, requestSecret, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type Visit, type VisitStore } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { contractorView, principalView } from './views.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { canCover } from './month.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { handleEscrow } from '../../app/api/escrow/handler.ts';

after(async () => { await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(); });
const WASM = fileURLToPath(new URL('../../../public/zk/vigencia.wasm', import.meta.url));
const ZKEY = fileURLToPath(new URL('../../../public/zk/vigencia_final.zkey', import.meta.url));
const memory = (): VisitStore => { const d = new Map<string, string>(); return { getItem: k => d.get(k) ?? null, setItem: (k, v) => { d.set(k, String(v)); }, removeItem: k => { d.delete(k); } }; };
const kp = () => { const k = Keypair.random(); return { publicKey: k.publicKey(), secret: k.secret() }; };
const ESCROW = StrKey.encodeContract(Buffer.alloc(32, 7));
const FACTORY = 'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W';
const XLM = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const auth = (call: xdr.InvokeContractArgs, children: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({
  function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: children,
});
const address = (id: string) => new Address(id).toScVal();
const invoke = (contractId: string, functionName: string, args: xdr.ScVal[]) =>
  new xdr.InvokeContractArgs({ contractAddress: new Address(contractId).toScAddress(), functionName, args });

function deployOperation(accounts: NonNullable<Visit['accounts']>, escrow: string) {
  const admin = accounts.escrowAdmin.publicKey;
  const principal = accounts.principal.publicKey;
  const contractor = accounts.contractor.publicKey;
  const settings = nativeToScVal({
    engagement_id: 'month-' + admin, platform_fee: xdr.ScVal.scvU32(0),
    roles: { admin: new Address(admin), platform: new Address(deployment.escrowPlatform),
      dispute_resolvers: [new Address(deployment.escrowResolver)], approvers: [new Address(principal)],
      release_signers: [new Address(principal)], service_providers: [new Address(contractor)] },
    trustline: { address: new Address(XLM) },
    milestones: [{ amount: nativeToScVal(1_000_000_000n, { type: 'i128' }), receiver: new Address(contractor) }],
  });
  const args = [settings];
  const call = invoke(FACTORY, 'tw_new_multi_release_escrow', [address(admin), xdr.ScVal.scvBytes(Buffer.alloc(32)),
    xdr.ScVal.scvBytes(Buffer.alloc(32)), xdr.ScVal.scvSymbol('initialize_escrow'), xdr.ScVal.scvVec(args)]);
  return Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(call), auth: [
    new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: auth(call, [auth(invoke(escrow, 'initialize_escrow', args))]) }),
  ] });
}

// ---------- the payment checkpoint across a reload ----------
function patchRpc(status: () => { status: string; latestLedgerCloseTime: number }) {
  const proto = rpc.Server.prototype as unknown as Record<string, unknown>;
  const saved = { getTransaction: proto.getTransaction, sendTransaction: proto.sendTransaction };
  proto.getTransaction = async () => status();
  proto.sendTransaction = async () => ({ status: 'PENDING' });
  return () => Object.assign(proto, saved);
}
function deployVisit() {
  const store = memory();
  const v: Visit = { ...emptyVisit(), accounts: { principal: kp(), contractor: kp(), escrowAdmin: kp() },
    month: { step: 'deploy', cupos: 3, equipo: 1, mascara: 15, handed: [], counted: 0, approved: false, released: false } };
  saveVisit(store, v);
  let deploys = 0;
  const api = async (body: { op: string }) => {
    if (body.op === 'deploy') {
      deploys++;
      const contractId = StrKey.encodeContract(Buffer.alloc(32, deploys));
      const tx = new TransactionBuilder(new Account(v.accounts!.escrowAdmin.publicKey, '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
        .addOperation(deployOperation(v.accounts!, contractId)).setTimeout(300).build();
      return { unsignedXdr: tx.toXDR(), contractId, relayAuthorization: 'f'.repeat(64), escrowAuthorization: 'e'.repeat(64) };
    }
    return { hash: '0'.repeat(64) };
  };
  return { store, api, deploys: () => deploys };
}
const cfg = { ...chainConfig(), confirmTimeoutMs: 30 };

test('R1 a deploy whose confirmation was lost resumes with the same escrow after a reload', async () => {
  const { store, api, deploys } = deployVisit();
  let landed = false;
  const restore = patchRpc(() => ({ status: landed ? 'SUCCESS' : 'NOT_FOUND', latestLedgerCloseTime: Math.floor(Date.now() / 1000) }));
  try {
    await assert.rejects(stellarPayments(cfg, store, { api: api as never }).deploy(), /not confirmed/);
    const kept = loadVisit(store).month?.paymentTx;
    assert.equal(kept?.operation, 'deploy');
    landed = true;
    const escrow = await stellarPayments(cfg, store, { api: api as never }).deploy(); // a new instance: the reload
    assert.equal(escrow, kept?.escrow);
    assert.equal(kept?.relayAuthorization, 'f'.repeat(64));
    assert.equal(loadVisit(store).month?.escrowAuthorization, 'e'.repeat(64));
    assert.equal(deploys(), 1, 'no second escrow');
  } finally { restore(); }
});

test('R1 a deploy that expired unlanded is built again, and nothing was orphaned', async () => {
  const { store, api, deploys } = deployVisit();
  const restore = patchRpc(() => ({ status: 'NOT_FOUND', latestLedgerCloseTime: Math.floor(Date.now() / 1000) + 3600 }));
  try {
    await assert.rejects(stellarPayments(cfg, store, { api: api as never }).deploy(), /not confirmed/);
    assert.equal(loadVisit(store).month?.paymentTx, undefined);
  } finally { restore(); }
  const restore2 = patchRpc(() => ({ status: 'SUCCESS', latestLedgerCloseTime: Math.floor(Date.now() / 1000) }));
  try {
    await stellarPayments(cfg, store, { api: api as never }).deploy();
    assert.equal(deploys(), 2);
  } finally { restore2(); }
});

// ---------- the views, with the whole state ----------
test('R1 principalView with the whole state and the whole visit returns no name, certificate, nullifier or key', () => {
  const store = memory();
  saveVisit(store, emptyVisit());
  requestSecret(store, 'CERT-2026-00417');
  const plan = planIssue(loadVisit(store), { certificationId: 'CERT-2026-00417', equipo: 1, programa: 2, ...datesOf() }, 'C' + 'J'.repeat(55));
  const v0 = withIssued(loadVisit(store), plan);
  const visit: Visit = { ...v0, accounts: { principal: kp(), contractor: kp(), escrowAdmin: kp() },
    month: { step: 'done', escrow: ESCROW, periodId: 'ab'.repeat(32), cupos: 3, equipo: 1, mascara: 15, handed: [], counted: 2, approved: false, released: false,
      countedBy: ['demo-crew-1', 'demo-crew-2'], operatorId: 'CERT-2026-00417', issuer: 'C' + 'J'.repeat(55) },
    presentations: { ['ab'.repeat(32)]: { certificationId: 'CERT-2026-00417', proof: '{}', publicSignals: ['1'], nullifier: '987654321987654321', presentedRoot: '1', at: 1 } } };
  const state = { crew: [{ id: 'CERT-2026-00417', nombre: 'Valentina Rocaescarcha', rut: '12.345.678-9' }, { id: 'demo-crew-1', nombre: 'Simón Pradocobre' }, { id: 'demo-crew-2', nombre: 'Lina Cordaluna' }] };
  const out = JSON.stringify(principalView(state, visit));
  for (const needle of ['Valentina', 'Rocaescarcha', 'Simón', 'Pradocobre', 'Lina', 'Cordaluna', '12.345.678', 'CERT-2026-00417', 'demo-crew', '987654321987654321',
    visit.accounts!.principal.secret, visit.accounts!.contractor.publicKey]) assert.ok(!out.includes(needle), needle);
  const cv = contractorView(state as never, visit);
  for (const row of cv.crew) assert.deepEqual(Object.keys(row).sort(), ['estado', 'nombre']);
  assert.ok(!JSON.stringify(cv).includes('12.345.678'));
});

// ---------- fewer slots than the demo crew ----------
for (const slots of [1, 2]) test('the last slot remains open when the month needs ' + slots, async () => {
  const store = memory();
  saveVisit(store, emptyVisit());
  requestSecret(store, 'op');
  const plan = planIssue(loadVisit(store), { certificationId: 'op', equipo: 1, programa: 2, ...datesOf() }, 'C' + 'J'.repeat(55));
  const v0 = withIssued(loadVisit(store), { ...plan, credential: { ...plan.credential, confirmed: 'issued' } });
  const demo = v0.demoCrew.map(c => ({ ...c, confirmed: 'issued' as const }));
  assert.deepEqual(canCover({ equipo: 1, cantidad: slots, mascara: 15 }, [...demo, v0.credentials.op]), { ok: true });
  saveVisit(store, { ...v0, demoCrew: demo, month: { step: 'demo-proofs', escrow: ESCROW, periodId: 'cd'.repeat(32), issuer: 'C' + 'J'.repeat(55), operatorId: 'op',
    cupos: slots, equipo: 1, mascara: 15, handed: [], counted: 0, approved: false, released: false } });
  const seen = new Set<string>();
  let approved = false; let approveCalls = 0;
  const chain: CrewNetwork = {
    root: async () => plan.root, context: async () => 5n,
    submissionCounted: async (_p, n) => seen.has(n), submit: async (_p, _proof, n) => { seen.add(n); },
    period: async () => ({ count: seen.size, approved, cupos: slots, issuer: 'C' + 'J'.repeat(55), equipo: 1, mascara: 15, fecha_control: 20261207 }), approve: async () => { approveCalls++; approved = true; },
  };
  await crewPayments(store, chain, { wasm: WASM, zkey: ZKEY }).sendDemoProofs();
  const visit = loadVisit(store);
  assert.equal(visit.month?.approved, false);
  assert.equal(seen.size, slots - 1);
  assert.equal(approveCalls, 0);
  assert.equal(principalView({}, visit).cubiertos, slots - 1);
  assert.equal(principalView({}, visit).cupos, slots);
});

// ---------- the route ----------
const req = (body: object) => new Request('http://localhost/api/escrow', { method: 'POST', body: JSON.stringify(body) });
test('the route refuses a non-escrow operation before contacting the service', async () => {
  const k = Keypair.random();
  const tx = new TransactionBuilder(new Account(k.publicKey(), '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.manageData({ name: 'memo', value: 'sample' }))
    .setTimeout(30).build();
  tx.sign(k);
  const hits: { auth: string | null }[] = [];
  const res = await handleEscrow(req({ op: 'send', signedXdr: tx.toXDR() }), { apiKey: 'k', fetch: async (input, init) => {
    hits.push({ auth: new Headers(init?.headers).get('x-api-key') ?? new Headers(init?.headers).get('authorization') });
    return Response.json({ txHash: 'a'.repeat(64) });
  } });
  assert.equal(res.status, 400);
  assert.equal(hits.length, 0);
});

test('the route deploys with the configured platform and resolver', async () => {
  let body = '';
  const a = () => Keypair.random().publicKey();
  await handleEscrow(req({ op: 'deploy', principal: a(), contractor: a(), admin: a(), platform: a(), resolver: a(), engagementId: 'x' }),
    { apiKey: 'k', fetch: async (_i, init) => { body = String(init?.body); return Response.json({ unsignedXdr: 'AAAA', contractId: ESCROW }); } });
  assert.ok(body.includes(deployment.escrowPlatform));
  assert.ok(body.includes(deployment.escrowResolver));
});

test('R1 the route rejects malformed bodies and ops without calling the service', async () => {
  let calls = 0;
  const f = async () => { calls++; return Response.json({}); };
  for (const raw of ['[]', 'null', '"get"', '{"op":["get"]}', '{"op":"GET"}', '{"op":"get","contractId":"GABC"}', '{"op":"fund","contractId":"' + ESCROW + '","principal":"' + ESCROW + '"}']) {
    const res = await handleEscrow(new Request('http://localhost/api/escrow', { method: 'POST', body: raw }), { apiKey: 'k', fetch: f });
    assert.equal(res.status, 400, raw);
  }
  assert.equal(calls, 0);
});

// ---------- round 3: new cases ----------
for (const [label, mismatch] of [['non-escrow operation', false], ['different escrow', true]] as const) {
  test('the browser refuses to sign funding with a ' + label, async () => {
    const { store } = deployVisit();
    const v = loadVisit(store);
    saveVisit(store, { ...v, month: { ...v.month!, step: 'fund', escrow: ESCROW } });
    let sent = '';
    const api = async (body: { op: string; signedXdr?: string }) => {
      if (body.op === 'fund') {
        const principal = v.accounts!.principal.publicKey;
        const otherEscrow = StrKey.encodeContract(Buffer.alloc(32, 19));
        const amount = nativeToScVal(1_000_000_000n, { type: 'i128' });
        const call = invoke(otherEscrow, 'fund_escrow', [address(principal), xdr.ScVal.scvVoid(), amount]);
        const transfer = invoke(XLM, 'transfer', [address(principal), address(otherEscrow), amount]);
        const operation = mismatch ? Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(call), auth: [
          new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
            rootInvocation: auth(call, [auth(transfer)]) }),
        ] }) : Operation.manageData({ name: 'memo', value: 'sample' });
        const tx = new TransactionBuilder(new Account(principal, '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
          .addOperation(operation).setTimeout(300).build();
        return { unsignedXdr: tx.toXDR(), relayAuthorization: 'f'.repeat(64) };
      }
      sent = body.signedXdr ?? ''; return { hash: '0'.repeat(64) };
    };
    const restore = patchRpc(() => ({ status: sent ? 'SUCCESS' : 'NOT_FOUND', latestLedgerCloseTime: Math.floor(Date.now() / 1000) }));
    try {
      await assert.rejects(stellarPayments(cfg, store, { api: api as never }).fund(ESCROW), /Unexpected unsigned payment transaction/);
      assert.equal(sent, '');
      assert.equal(loadVisit(store).month?.paymentTx, undefined);
    } finally { restore(); }
  });

}

test('concurrent release requests share the same failed period read', async () => {
  const { store } = deployVisit();
  const v = loadVisit(store);
  saveVisit(store, { ...v, month: { ...v.month!, step: 'done', escrow: ESCROW, periodId: 'ef'.repeat(32) } });
  const proto = rpc.Server.prototype as unknown as Record<string, unknown>;
  const saved = proto.simulateTransaction;
  let builds = 0; let sent = false;
  proto.simulateTransaction = async () => { throw new Error('read'); };
  const restore = patchRpc(() => ({ status: sent ? 'SUCCESS' : 'NOT_FOUND', latestLedgerCloseTime: Math.floor(Date.now() / 1000) }));
  try {
    const p = stellarPayments(cfg, store, { api: (async () => { builds++; return { unsignedXdr: '' }; }) as never });
    const [a, b] = [p.release(), p.release()];
    assert.equal(a, b);
    await assert.rejects(a);
    assert.equal(builds, 0, 'nothing built when the period cannot be read');
  } finally { restore(); proto.simulateTransaction = saved; }
});
