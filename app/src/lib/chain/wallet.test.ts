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
