// The visit's ordinary accounts, testnet only:
//   - the fee account, created in the browser and funded once by the testnet faucet (friendbot); it pays
//     the fees of every signature of the visit and creates the other accounts;
//   - the three company accounts (principal, contractor, escrow admin), created by the fee account in one
//     transaction.
// Every key is kept in the visit before anything is sent, so a retry after a failure reuses it and never
// creates a second account. The network is passed in: the browser uses stellarAccountsNetwork(), tests a
// simulated one.
import type { Keypair, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';

export type { Keypair };

export type AccountsNetwork = {
  newKeypair(): Keypair | Promise<Keypair>;
  /** Whether the account exists; throws when the network cannot be read (not the same as «does not exist»). */
  accountExists(publicKey: string): Promise<boolean>;
  /** Asks the testnet faucet to create and fund the account. */
  friendbot(publicKey: string): Promise<void>;
  /** One transaction from `fee` with a createAccount operation per entry; resolves once it is on the ledger. */
  createAccounts(fee: Keypair, to: { publicKey: string; startingBalance: string }[]): Promise<{ hash: string }>;
};

/** The faucet did not fund the fee account; the screen says so and offers to retry. */
export class FaucetError extends Error {
  constructor(cause: unknown) {
    super('the testnet faucet did not fund the fee account');
    this.cause = cause;
  }
}

/** The principal funds the 100 XLM milestone. The admin covers the factory deployment and account reserve. */
export const VISIT_BALANCES = { principal: '110', contractor: '10', escrowAdmin: '40' } as const;
export type VisitAccounts = { principal: string; contractor: string; escrowAdmin: string };

/** The network could not be read: the screen says so (not that the faucet failed) and offers to retry. */
export class NetworkReadError extends Error {
  constructor(cause: unknown) {
    super('the testnet network could not be read', { cause });
    this.name = 'NetworkReadError';
  }
}

async function exists(net: AccountsNetwork, publicKey: string): Promise<boolean> {
  try {
    return await net.accountExists(publicKey);
  } catch (e) {
    throw new NetworkReadError(e);
  }
}

// One fee-account creation per visit store at a time: a double tap or a repeated effect on first load gets
// the same account instead of a second key and a second faucet call.
const feeInFlight = new WeakMap<VisitStore, Promise<string>>();

/** The visit's fee account, funded; created and funded only once per visit. Returns its public key. */
export function ensureFeeAccount(store: VisitStore, net: AccountsNetwork): Promise<string> {
  const running = feeInFlight.get(store);
  if (running) return running;
  const p = ensureFeeAccountOnce(store, net).finally(() => feeInFlight.delete(store));
  feeInFlight.set(store, p);
  return p;
}

async function ensureFeeAccountOnce(store: VisitStore, net: AccountsNetwork): Promise<string> {
  let visit = loadVisit(store);
  if (!visit.feeAccount) {
    visit = { ...visit, feeAccount: await net.newKeypair() };
    saveVisit(store, visit); // kept before the faucet is called
  }
  const fee = visit.feeAccount!;
  if (await exists(net, fee.publicKey)) return fee.publicKey;
  try {
    await net.friendbot(fee.publicKey);
  } catch (e) {
    throw new FaucetError(e);
  }
  return fee.publicKey;
}

/** The principal, contractor and escrow admin accounts of the visit, created once from the fee account. */
export async function createVisitAccounts(store: VisitStore, net: AccountsNetwork): Promise<VisitAccounts> {
  let visit = loadVisit(store);
  if (!visit.feeAccount) throw new Error('the fee account does not exist yet');
  if (!visit.accounts) {
    visit = { ...visit, accounts: { principal: await net.newKeypair(), contractor: await net.newKeypair(), escrowAdmin: await net.newKeypair() } };
    saveVisit(store, visit); // kept before the transaction is sent
  }
  const a = visit.accounts!;
  const out = { principal: a.principal.publicKey, contractor: a.contractor.publicKey, escrowAdmin: a.escrowAdmin.publicKey };
  // The three are created in one transaction: if the principal exists, the transaction landed.
  if (await exists(net, out.principal)) return out;
  await net.createAccounts(visit.feeAccount!, [
    { publicKey: out.principal, startingBalance: VISIT_BALANCES.principal },
    { publicKey: out.contractor, startingBalance: VISIT_BALANCES.contractor },
    { publicKey: out.escrowAdmin, startingBalance: VISIT_BALANCES.escrowAdmin },
  ]);
  return out;
}

/** The real network: testnet RPC and friendbot. The SDK is loaded only when this is used. */
export function stellarAccountsNetwork(cfg: { rpcUrl: string; networkPassphrase: string; friendbotUrl: string; confirmTimeoutMs?: number }): AccountsNetwork {
  const sdk = () => import('@stellar/stellar-sdk');
  return {
    newKeypair: stellarKeypair,
    async accountExists(publicKey) {
      const { rpc } = await sdk();
      try {
        await new rpc.Server(cfg.rpcUrl).getAccount(publicKey);
        return true;
      } catch (e) {
        // The RPC answers «Account not found» for a missing account; anything else is a failed read.
        if (/not found/i.test(String((e as Error)?.message ?? e))) return false;
        throw e;
      }
    },
    async friendbot(publicKey) {
      const r = await fetch(`${cfg.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
      if (!r.ok) throw new Error(`friendbot answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    },
    async createAccounts(fee, to) {
      const { Keypair: Kp, Operation, TransactionBuilder, rpc } = await sdk();
      const server = new rpc.Server(cfg.rpcUrl);
      const source = await server.getAccount(fee.publicKey);
      let b = new TransactionBuilder(source, { fee: '1000', networkPassphrase: cfg.networkPassphrase });
      for (const a of to) b = b.addOperation(Operation.createAccount({ destination: a.publicKey, startingBalance: a.startingBalance }));
      const tx = b.setTimeout(60).build();
      tx.sign(Kp.fromSecret(fee.secret));
      const sent = await server.sendTransaction(tx);
      if (sent.status === 'ERROR') throw new Error('account creation was refused');
      const status = await waitForTransaction(server, sent.hash, cfg.confirmTimeoutMs ?? 60_000);
      if (status !== 'SUCCESS') throw new Error(`account creation ${status}`);
      return { hash: sent.hash };
    },
  };
}

/** A fresh Stellar keypair (ed25519), as the visit stores it. */
export async function stellarKeypair(): Promise<Keypair> {
  const { Keypair: Kp } = await import('@stellar/stellar-sdk');
  const k = Kp.random();
  return { publicKey: k.publicKey(), secret: k.secret() };
}

/** Polls the RPC until the transaction leaves NOT_FOUND or the time runs out. */
export async function waitForTransaction(server: { getTransaction(h: string): Promise<{ status: string }> }, hash: string, timeoutMs: number): Promise<string> {
  const t0 = Date.now();
  for (;;) {
    const r = await server.getTransaction(hash);
    if (r.status !== 'NOT_FOUND') return r.status;
    if (Date.now() - t0 > timeoutMs) return 'TIMEOUT';
    await new Promise(ok => setTimeout(ok, 1500));
  }
}
