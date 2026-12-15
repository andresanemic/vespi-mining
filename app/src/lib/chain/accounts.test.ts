import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { FaucetError, VISIT_BALANCES, createVisitAccounts, ensureFeeAccount, type AccountsNetwork } from './accounts.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, type VisitStore } from './visit.ts';

const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
};

/** A simulated network: accounts that exist, a faucet that can fail, and a record of every call. */
function fakeNetwork(opts: { faucetFailures?: number; createFailures?: number; lostAnswers?: number } = {}) {
  const exists = new Set<string>();
  let n = 0;
  let faucetFailures = opts.faucetFailures ?? 0;
  let createFailures = opts.createFailures ?? 0;
  let lostAnswers = opts.lostAnswers ?? 0;
  const calls = { keypairs: 0, faucet: [] as string[], create: [] as { from: string; to: { publicKey: string; startingBalance: string }[] }[] };
  const net: AccountsNetwork = {
    newKeypair: () => { calls.keypairs++; n++; return { publicKey: `G-KEY-${n}`, secret: `secret-${n}` }; },
    accountExists: async (pk: string) => exists.has(pk),
    friendbot: async (pk: string) => {
      calls.faucet.push(pk);
      if (faucetFailures > 0) { faucetFailures--; throw new Error('faucet unreachable'); }
      exists.add(pk);
    },
    createAccounts: async (fee, to) => {
      calls.create.push({ from: fee.publicKey, to });
      if (createFailures > 0) { createFailures--; throw new Error('rpc error'); }
      for (const a of to) exists.add(a.publicKey);
      if (lostAnswers > 0) { lostAnswers--; throw new Error('timeout waiting for the answer'); }
      return { hash: `tx-${calls.create.length}` };
    },
  };
  return { net, calls, exists };
}

test('the fee account is created once, funded by the faucet, and kept in the visit', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork();
  const a = await ensureFeeAccount(store, net);
  const b = await ensureFeeAccount(store, net);
  assert.equal(a, b);
  assert.equal(calls.keypairs, 1);
  assert.deepEqual(calls.faucet, [a], 'the faucet is asked once');
  assert.equal(loadVisit(store).feeAccount?.publicKey, a);
});

test('resumes after a failed friendbot call without creating a second fee account', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork({ faucetFailures: 1 });
  await assert.rejects(ensureFeeAccount(store, net), (e: unknown) => e instanceof FaucetError);
  // The key was kept before calling the faucet: the retry funds that same account.
  const saved = loadVisit(store).feeAccount?.publicKey;
  assert.ok(saved);
  const fee = await ensureFeeAccount(store, net);
  assert.equal(fee, saved);
  assert.equal(calls.keypairs, 1, 'no second fee account');
  assert.deepEqual(calls.faucet, [saved, saved]);
});

test('the three visit accounts are created in one transaction from the fee account, with their balances', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork();
  const fee = await ensureFeeAccount(store, net);
  const accounts = await createVisitAccounts(store, net);
  assert.equal(calls.create.length, 1);
  assert.equal(calls.create[0].from, fee);
  assert.deepEqual(calls.create[0].to.map(a => a.startingBalance), [VISIT_BALANCES.principal, VISIT_BALANCES.contractor, VISIT_BALANCES.escrowAdmin]);
  assert.deepEqual(calls.create[0].to.map(a => a.publicKey), [accounts.principal, accounts.contractor, accounts.escrowAdmin]);
  // Asked again, nothing new is created.
  assert.deepEqual(await createVisitAccounts(store, net), accounts);
  assert.equal(calls.create.length, 1);
});

test('a failed account creation is retried with the same keys', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork({ createFailures: 1 });
  await ensureFeeAccount(store, net);
  await assert.rejects(createVisitAccounts(store, net));
  const kept = loadVisit(store).accounts;
  assert.ok(kept, 'the keys are kept before sending');
  const accounts = await createVisitAccounts(store, net);
  assert.equal(accounts.principal, kept.principal.publicKey);
  assert.deepEqual(calls.create[0].to, calls.create[1].to);
});

test('a creation that landed but whose answer was lost is not sent again', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork({ lostAnswers: 1 });
  await ensureFeeAccount(store, net);
  await assert.rejects(createVisitAccounts(store, net));
  const accounts = await createVisitAccounts(store, net);
  assert.equal(calls.create.length, 1, 'the accounts already exist on the network');
  assert.equal(accounts.principal, loadVisit(store).accounts?.principal.publicKey);
});

test('accounts are not created before the fee account exists', async () => {
  const store = memoryStore();
  const { net } = fakeNetwork();
  await assert.rejects(createVisitAccounts(store, net), /fee account/);
});

// ── Corrections after the review (A2b) ──────────────────────────────────────────────────────────────
test('R1-11 two first calls at once create one fee account', async () => {
  const store = memoryStore();
  let n = 0;
  const faucet: string[] = [];
  const net: AccountsNetwork = {
    newKeypair: async () => { const i = ++n; await new Promise(r => setTimeout(r, 5)); return { publicKey: `G-${i}`, secret: `s-${i}` }; },
    accountExists: async () => faucet.length > 0,
    friendbot: async pk => { faucet.push(pk); },
    createAccounts: async () => ({ hash: 'x' }),
  };
  const [a, b] = await Promise.all([ensureFeeAccount(store, net), ensureFeeAccount(store, net)]);
  assert.equal(a, b);
  assert.deepEqual(faucet, [a]);
});

test('when the network cannot be read, a funded fee account is not blamed on the faucet, and the faucet is not called', async () => {
  const store = memoryStore();
  const { net, calls } = fakeNetwork();
  await ensureFeeAccount(store, net);
  const outage: AccountsNetwork = { ...net, accountExists: async () => { throw new Error('RPC unreachable'); } };
  await assert.rejects(ensureFeeAccount(store, outage), (e: unknown) => !(e instanceof FaucetError) && /could not be read/.test((e as Error).message));
  assert.equal(calls.faucet.length, 1);
});
