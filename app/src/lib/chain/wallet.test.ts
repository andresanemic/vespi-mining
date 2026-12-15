import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { ensureWallet, type WalletPort } from './wallet.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, type VisitStore } from './visit.ts';

const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
};
const fakeWallets = (failFirst = false) => {
  const created: string[] = [];
  let fail = failFirst;
  const port: WalletPort = {
    async create(role) {
      if (fail) { fail = false; throw new Error('passkey cancelled'); }
      created.push(role);
      return { contractId: `C-${role}-${created.length}`, credentialId: `cred-${role}-${created.length}` };
    },
    async isDeployed() { return true; },
    async signAnchor() { throw new Error('not used'); },
  };
  return { port, created };
};

test("a role's wallet is created the first time it signs and reused after that", async () => {
  const store = memoryStore();
  const { port, created } = fakeWallets();
  const a = await ensureWallet('operador', store, port);
  const b = await ensureWallet('operador', store, port);
  assert.equal(a.contractId, b.contractId);
  assert.deepEqual(created, ['operador']);
  assert.deepEqual(loadVisit(store).wallets.operador, { contractId: a.contractId, credentialId: 'cred-operador-1' });
});

test('each role has its own wallet', async () => {
  const store = memoryStore();
  const { port, created } = fakeWallets();
  const op = await ensureWallet('operador', store, port);
  const je = await ensureWallet('jefatura', store, port);
  assert.notEqual(op.contractId, je.contractId);
  assert.deepEqual(created, ['operador', 'jefatura']);
});

test('a wallet creation that fails leaves nothing in the visit, and the next attempt creates it', async () => {
  const store = memoryStore();
  const { port, created } = fakeWallets(true);
  await assert.rejects(ensureWallet('instructor', store, port));
  assert.equal(loadVisit(store).wallets.instructor, undefined);
  await ensureWallet('instructor', store, port);
  assert.deepEqual(created, ['instructor']);
});

// ── Corrections after the review (A2b) ──────────────────────────────────────────────────────────────
// @ts-expect-error Node runs these TypeScript files directly.
import { DEPLOY_WAIT_MS, clearVisitStorage, sentHashOf, WalletDeployError } from './wallet.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { isPasskeyCancelled } from './anchor.ts';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const kitDist = (f: string) => pathToFileURL(path.join(HERE, '../../../node_modules/smart-account-kit/dist', f)).href;

test('a deployment sent but not yet seen keeps the wallet, waits for it, and a retry makes no second passkey', async () => {
  const store = memoryStore();
  let passkeys = 0;
  let landed = false;
  const port: WalletPort = {
    async create() { passkeys++; return { contractId: 'C-SLOW', credentialId: 'cred-slow', deployed: false }; },
    async isDeployed() { return landed; },
    async signAnchor() { throw new Error('unused'); },
  };
  // Not seen within the wait: the error says so, and the wallet is dropped so the next attempt can start over...
  await assert.rejects(ensureWallet('jefatura', store, port, { waitMs: 20, pollMs: 5 }), (e: unknown) => e instanceof WalletDeployError && e.kind === 'timeout');
  assert.equal(loadVisit(store).wallets.jefatura, undefined);
  // ...but while it may still land, it is kept and waited for: it lands, and no second passkey is made.
  const p = ensureWallet('jefatura', store, { ...port, async create() { passkeys++; return { contractId: 'C-SLOW2', credentialId: 'cred-2', deployed: false }; } }, { waitMs: 500, pollMs: 5 });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(loadVisit(store).wallets.jefatura?.contractId, 'C-SLOW2', 'kept as soon as it was sent');
  landed = true;
  assert.deepEqual(await p, { contractId: 'C-SLOW2' });
  assert.equal(passkeys, 2);
  await ensureWallet('jefatura', store, port, { waitMs: 20, pollMs: 5 });
  assert.equal(passkeys, 2, 'the kept wallet is reused');
  assert.equal(DEPLOY_WAIT_MS, 60_000);
});

test('two first calls for the same role at once create one passkey', async () => {
  const store = memoryStore();
  let passkeys = 0;
  const port: WalletPort = {
    async create() { passkeys++; await new Promise(r => setTimeout(r, 10)); return { contractId: `C-${passkeys}`, credentialId: `cred-${passkeys}`, deployed: true }; },
    async isDeployed() { return true; },
    async signAnchor() { throw new Error('unused'); },
  };
  const [a, b] = await Promise.all([ensureWallet('operador', store, port), ensureWallet('operador', store, port)]);
  assert.equal(passkeys, 1);
  assert.deepEqual(a, b);
});

test("the kit's results: a hash means sent, even after its own wait ran out; a cancelled passkey reads as cancelled", async () => {
  const { SubmissionError, SmartAccountError } = await import(kitDist('errors.js'));
  // The kit's polling gave up (tx-ops.js: «Transaction confirmation timed out», with the hash).
  const hash = 'ab'.repeat(32);
  assert.equal(sentHashOf({ success: false, hash, error: new SubmissionError('Transaction confirmation timed out', hash) }), hash);
  // The real kit catches the WebAuthn error and returns it wrapped (tx-ops.js signAndSubmit).
  const txOps = await import(kitDist('kit/tx-ops.js'));
  const notAllowed = Object.assign(new Error('The operation either timed out or was not allowed.'), { name: 'NotAllowedError' });
  const res = await txOps.signAndSubmit(
    { getContractId: () => 'C-JEFATURA', signResimulateAndPrepare: async () => { throw notAllowed; } },
    { built: { operations: [{ type: 'invokeHostFunction', func: {} }] }, simulationData: { result: { auth: [] } } },
    {},
  );
  assert.equal(res.success, false);
  assert.ok(res.error instanceof SmartAccountError);
  let thrown: unknown;
  try { sentHashOf(res); } catch (e) { thrown = e; }
  assert.ok(thrown, 'nothing was sent');
  assert.equal(isPasskeyCancelled(thrown), true, 'the cause chain reaches NotAllowedError');
});

test("restarting the tour removes the kit's records of this visit's wallets and its session, and ends the visit", async () => {
  const store = memoryStore();
  const { saveVisit, emptyVisit } = await import('./visit.ts' as string);
  saveVisit(store, { ...emptyVisit(), wallets: { operador: { contractId: 'C-OP', credentialId: 'cred-op' }, jefatura: { contractId: 'C-JE', credentialId: 'cred-je' } } });
  const deleted: string[] = [];
  let sessionCleared = false;
  await clearVisitStorage(store, {
    async delete(id: string) { deleted.push(id); },
    async getSession() { return { credentialId: 'cred-je', contractId: 'C-JE' }; },
    async clearSession() { sessionCleared = true; },
  });
  assert.deepEqual(deleted.sort(), ['cred-je', 'cred-op']);
  assert.equal(sessionCleared, true);
  assert.deepEqual(loadVisit(store).wallets, {});
  // Another visit's session is left alone.
  const store2 = memoryStore();
  saveVisit(store2, { ...emptyVisit(), wallets: { operador: { contractId: 'C-OP', credentialId: 'cred-op' } } });
  let cleared2 = false;
  await clearVisitStorage(store2, { async delete() {}, async getSession() { return { credentialId: 'cred-other', contractId: 'C-OTHER' }; }, async clearSession() { cleared2 = true; } });
  assert.equal(cleared2, false);
});

// ── Second pass of corrections (A2c) ────────────────────────────────────────────────────────────────
// @ts-expect-error Node runs these TypeScript files directly.
import { saveVisit as saveVisitA2c, emptyVisit as emptyVisitA2c } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { kitWalletPort } from './wallet.ts';

const portA2c = (over: Partial<WalletPort>): WalletPort => ({
  create: async () => { throw new Error('unused'); },
  isDeployed: async () => true,
  signAnchor: async () => { throw new Error('unused'); },
  ...over,
});

test('A2c-A the wallet is in the visit as soon as its passkey exists, while the deployment is still on its way', async () => {
  const store = memoryStore();
  let release!: () => void;
  const kitStillPolling = new Promise<void>(r => { release = r; });
  const port = portA2c({
    create: async (_role, onCreated) => {
      onCreated?.({ contractId: 'C-NEW', credentialId: 'cred-new' });
      await kitStillPolling; // the deployment left; the kit is still waiting for it
      return { contractId: 'C-NEW', credentialId: 'cred-new', deployed: true };
    },
  });
  const p = ensureWallet('operador', store, port);
  await new Promise(r => setTimeout(r, 10));
  // A reload now finds the wallet, so the next attempt waits for it instead of making a second passkey.
  assert.deepEqual(loadVisit(store).wallets.operador, { contractId: 'C-NEW', credentialId: 'cred-new' });
  release();
  assert.deepEqual(await p, { contractId: 'C-NEW' });
});

test('A2c-A a deployment the network refused leaves no wallet behind', async () => {
  const store = memoryStore();
  const port = portA2c({
    create: async (_role, onCreated) => {
      onCreated?.({ contractId: 'C-NEW', credentialId: 'cred-new' });
      throw new WalletDeployError('failed', 'nothing was sent: the network did not accept the wallet deployment (ERROR)');
    },
  });
  await assert.rejects(ensureWallet('operador', store, port), /nothing was sent/);
  assert.equal(loadVisit(store).wallets.operador, undefined);
});

test('A2c-B a saved wallet is kept when the network cannot be read, and the error says so', async () => {
  const store = memoryStore();
  saveVisitA2c(store, { ...emptyVisitA2c(), wallets: { jefatura: { contractId: 'C-JEFATURA', credentialId: 'cred-je' } } });
  const port = portA2c({ isDeployed: async () => { throw new Error('fetch failed'); } });
  await assert.rejects(ensureWallet('jefatura', store, port, { waitMs: 20, pollMs: 5 }), (e: unknown) => e instanceof WalletDeployError && e.kind === 'network');
  assert.deepEqual(loadVisit(store).wallets.jefatura, { contractId: 'C-JEFATURA', credentialId: 'cred-je' });
});

test('A2c-B the real port does not answer «not deployed» when the RPC cannot be reached', async () => {
  const cfg = { rpcUrl: 'https://127.0.0.1:9', networkPassphrase: 'Test SDF Network ; September 2015', accountWasmHash: '00'.repeat(32), webauthnVerifierAddress: 'C', receiptAnchor: 'C', appName: 'test' };
  const port = kitWalletPort(cfg, 'unused');
  await assert.rejects(port.isDeployed('CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ'));
});

test('A2c-C a send the port did not see the RPC accept is not sent, even when the kit names a hash', () => {
  const H = '11'.repeat(32);
  const timedOut = { success: false, hash: H, error: new Error('Transaction confirmation timed out') };
  assert.throws(() => sentHashOf(timedOut, null), /nothing was sent/);
  assert.equal(sentHashOf(timedOut, H), H);
  assert.equal(sentHashOf(timedOut), H, 'without the port\'s view, the kit\'s own «timed out» still means sent');
});

// ── Third pass (A2d) ────────────────────────────────────────────────────────────────────────────────
test('A2d-1 a deployment whose send ended in a lost answer keeps the wallet and waits for the network to say', async () => {
  const store = memoryStore();
  let reads = 0;
  const lost = Object.assign(new Error('Failed to fetch'), { name: 'AxiosError' });
  const port = portA2c({
    create: async (_role, onCreated) => { onCreated?.({ contractId: 'C-NEW', credentialId: 'cred-new' }); throw lost; },
    isDeployed: async () => ++reads >= 3, // the deployment had been delivered; it shows up on the third read
  });
  assert.deepEqual(await ensureWallet('operador', store, port, { waitMs: 200, pollMs: 5 }), { contractId: 'C-NEW' });
  assert.deepEqual(loadVisit(store).wallets.operador, { contractId: 'C-NEW', credentialId: 'cred-new' });
});

test('A2d-1 the same lost answer, for a deployment the network then says does not exist, drops the wallet after the wait', async () => {
  const store = memoryStore();
  const port = portA2c({
    create: async (_role, onCreated) => { onCreated?.({ contractId: 'C-NEW', credentialId: 'cred-new' }); throw new Error('Failed to fetch'); },
    isDeployed: async () => false,
  });
  await assert.rejects(ensureWallet('operador', store, port, { waitMs: 20, pollMs: 5 }), (e: unknown) => e instanceof WalletDeployError && e.kind === 'timeout');
  assert.equal(loadVisit(store).wallets.operador, undefined);
});
