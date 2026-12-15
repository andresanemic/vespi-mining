import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { chainConfig } from './config.ts';

test('the chain configuration is testnet only and names the deployed contracts', () => {
  const c = chainConfig();
  assert.equal(c.networkPassphrase, 'Test SDF Network ; September 2015');
  assert.equal(c.rpcUrl, 'https://soroban-testnet.stellar.org');
  assert.equal(c.friendbotUrl, 'https://friendbot.stellar.org');
  assert.match(c.receiptAnchor, /^C[A-Z2-7]{55}$/);
  assert.match(c.crewGate, /^C[A-Z2-7]{55}$/);
  assert.equal(c.accountWasmHash, 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1');
  assert.match(c.webauthnVerifierAddress, /^C[A-Z2-7]{55}$/);
  assert.equal(c.confirmTimeoutMs, 60_000);
});

// ── Where the keys live, and the cap the screens get (A2b) ──────────────────────────────────────────
import { mock } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { browserChain } from './config.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { VISIT_KEY } from './visit.ts';

const SEED = /\bS[A-Z2-7]{55}\b/;
const webStorage = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); } };
};
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
let n = 0;
const fakeSeed = () => 'S' + Array.from({ length: 55 }, (_, i) => B32[(i * 7 + ++n) % 32]).join('');
const fakeDeps = (confirm: Promise<string> = Promise.resolve('SUCCESS')) => ({
  net: {
    newKeypair: () => ({ publicKey: `G${'A'.repeat(55 - String(++n).length)}${n}`, secret: fakeSeed() }),
    accountExists: async () => false,
    friendbot: async () => {},
    createAccounts: async () => ({ hash: 'tx-accounts' }),
  },
  chain: { isAnchored: async () => false, waitForTransaction: () => confirm },
  makePort: () => ({
    create: async () => ({ contractId: 'C-WALLET', credentialId: 'cred', deployed: true }),
    isDeployed: async () => true,
    signAnchor: async () => ({ txHash: 'tx-anchor' }),
  }),
});

test('the keys of a visit live in sessionStorage only: nothing with the shape of a seed, nor the visit, in localStorage', async () => {
  const session = webStorage();
  const local = webStorage();
  const g = globalThis as Record<string, unknown>;
  const before = { sessionStorage: g.sessionStorage, localStorage: g.localStorage };
  g.sessionStorage = session;
  g.localStorage = local;
  try {
    const c = await browserChain(undefined, fakeDeps());
    await c.ensureFeeAccount();
    await c.createVisitAccounts();
    await c.ensureWallet('jefatura');
    await c.anchorReceipt('jefatura', 'ab'.repeat(32));
    assert.ok(session.data.has(VISIT_KEY), 'the visit is in sessionStorage');
    assert.match(session.data.get(VISIT_KEY)!, SEED, 'and its seeds with it');
    for (const [k, v] of local.data) {
      assert.notEqual(k, VISIT_KEY, 'the visit is in localStorage');
      assert.doesNotMatch(v, SEED, `a seed in localStorage under ${k}`);
    }
  } finally {
    g.sessionStorage = before.sessionStorage;
    g.localStorage = before.localStorage;
  }
});

test('the screens get the 60 s cap: an unconfirmed anchor times out at 60 s, not later', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const store = webStorage();
    const c = await browserChain(store, fakeDeps(new Promise(() => {})));
    await c.ensureFeeAccount();
    await c.ensureWallet('jefatura');
    let outcome: unknown = 'pending';
    const p = c.anchorReceipt('jefatura', 'ab'.repeat(32)).then(() => 'resolved', (e: { kind?: string }) => e.kind);
    p.then(v => { outcome = v; });
    for (let i = 0; i < 20; i++) await Promise.resolve();
    mock.timers.tick(59_999);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    assert.equal(outcome, 'pending', 'gave up before 60 s');
    mock.timers.tick(1);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    assert.equal(outcome, 'timeout', 'no timeout at 60 s');
  } finally {
    mock.timers.reset();
  }
});

test('the registry runs on the configured crew_gate, and a credential secret stays in sessionStorage too', async () => {
  const session = webStorage();
  const local = webStorage();
  const g = globalThis as Record<string, unknown>;
  const before = { sessionStorage: g.sessionStorage, localStorage: g.localStorage };
  g.sessionStorage = session;
  g.localStorage = local;
  try {
    const OTHER_GATE = 'C' + 'Q'.repeat(55);
    const calls: { contractId: string; method: string }[] = [];
    const roots = new Map<string, string>();
    const deps = {
      ...fakeDeps(),
      contracts: { receiptAnchor: 'C' + 'R'.repeat(55), crewGate: OTHER_GATE },
      registry: { isAnchored: async () => roots.size > 0, waitForTransaction: async () => 'SUCCESS', currentRoot: async (i: string) => roots.get(i) ?? null, isRevoked: async () => false },
      makePort: () => ({
        create: async () => ({ contractId: 'C-WALLET', credentialId: 'cred', deployed: true }),
        isDeployed: async () => true,
        signAnchor: async () => ({ txHash: 'tx-anchor' }),
        invoke: async (_r: unknown, w: { contractId: string }, call: { contractId: string; method: string; args: { bytes32?: string }[] }, onSent?: (h: string) => void) => {
          calls.push(call); roots.set(w.contractId, call.args[1].bytes32!); onSent?.('tx-issue'); return { txHash: 'tx-issue' };
        },
      }),
    };
    const c = await browserChain(undefined, deps as unknown as Parameters<typeof browserChain>[1]);
    assert.equal(c.config.crewGate, OTHER_GATE);
    assert.equal(c.config.networkPassphrase, chainConfig().networkPassphrase, 'the network does not change');
    await c.ensureFeeAccount();
    await c.ensureWallet('jefatura');
    c.requestSecret('cert-1');
    const r = await c.validateCertification({ certificationId: 'cert-1', equipo: 'CAEX serie E', programa: 1 });
    assert.equal(r.kind, 'issued');
    assert.deepEqual(calls.map(x => [x.contractId, x.method]), [[OTHER_GATE, 'issue']]);
    assert.equal(await c.chainStatus('C-WALLET', 0, 'cert-1'), 'valid');
    const secret = JSON.parse(session.getItem(VISIT_KEY)!).requests['cert-1'].secret as string;
    assert.ok(secret.length > 20);
    assert.equal(local.data.size, 0, 'nothing in localStorage');
  } finally {
    g.sessionStorage = before.sessionStorage;
    g.localStorage = before.localStorage;
  }
});
