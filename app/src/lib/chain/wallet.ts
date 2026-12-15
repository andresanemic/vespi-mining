// One passkey smart wallet per role and per visit (Smart Account Kit 0.11.1, OpenZeppelin stellar-accounts
// v0.8.0). The wallet is created the first time its role signs: one touch to create the passkey (the kit
// deploys the wallet), and one touch for each signature after that. The visit's fee account pays every
// transaction and sends it by RPC; no relayer, no server account and no third-party indexer.
import type { Role, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, resetVisit, saveVisit } from './visit.ts';

export type Wallet = { contractId: string; credentialId: string };

/** How long ensureWallet waits for a deployment that was sent before giving up on it. */
export const DEPLOY_WAIT_MS = 60_000;

/** What signs for a role. The browser uses kitWalletPort(); tests use a simulated port. */
export type WalletPort = {
  /**
   * Creates a passkey and deploys its smart wallet. Calls `onCreated` with the wallet's address and passkey id
   * once the passkey exists and before the deployment is sent. `deployed` is false when the deployment was
   * sent but its confirmation was not seen yet. It throws WalletDeployError 'failed' when the network refused
   * the deployment; any other error after `onCreated` is read as «the deployment may have left».
   */
  create(role: Role, onCreated?: (wallet: Wallet) => void): Promise<Wallet & { deployed?: boolean }>;
  /** Whether the wallet contract exists on the network: false only when the network says it does not; throws when it cannot be read. */
  isDeployed(contractId: string): Promise<boolean>;
  /**
   * Has the role's passkey sign anchor(wallet, receiptHash) and sends it. Calls `onSent` with the transaction
   * hash as soon as it is sent, and resolves with that hash even when the kit's own wait ran out; it throws
   * only when nothing was sent (passkey cancelled, simulation refused).
   */
  signAnchor(role: Role, wallet: Wallet, receiptHash: string, onSent?: (txHash: string) => void): Promise<{ txHash: string }>;
};

/** An argument of a contract call, as the port encodes it: a wallet or contract address, 32 bytes as hex, or a u32. */
export type CallArg = { address: string } | { bytes32: string } | { u32: number };
export type ContractCall = { contractId: string; method: string; args: CallArg[] };

/**
 * Has the role's passkey sign any call its wallet authorizes (issue and revoke on crew_gate) and sends it, with the
 * same contract as signAnchor: `onSent` with the hash once the network accepted it; throws only when nothing was sent.
 */
export type CallPort = {
  invoke(role: Role, wallet: Wallet, call: ContractCall, onSent?: (txHash: string) => void): Promise<{ txHash: string }>;
};

/** A deployment that was sent and not seen on the network within the wait; the next attempt can start over. */
export class WalletDeployError extends Error {
  /** 'network': the network could not be read; the wallet is kept in the visit. */
  readonly kind: 'timeout' | 'failed' | 'network';
  constructor(kind: 'timeout' | 'failed' | 'network', message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.kind = kind;
    this.name = 'WalletDeployError';
  }
}

const inFlight = new WeakMap<VisitStore, Map<Role, Promise<{ contractId: string }>>>();

/**
 * The role's wallet in this visit, created on first use. The wallet is kept in the visit as soon as its
 * passkey exists, before its deployment is sent, so a retry or a reload never makes a second passkey while the
 * first may still land. A deployment the network says is absent after 60 s is dropped and the next attempt
 * creates a new one; a wallet is never dropped because the network could not be read.
 */
export function ensureWallet(role: Role, store: VisitStore, port: WalletPort, opts: { waitMs?: number; pollMs?: number } = {}): Promise<{ contractId: string }> {
  let byStore = inFlight.get(store);
  if (!byStore) inFlight.set(store, (byStore = new Map()));
  const running = byStore.get(role);
  if (running) return running;
  const p = ensureWalletOnce(role, store, port, opts).finally(() => byStore!.delete(role));
  byStore.set(role, p);
  return p;
}

async function ensureWalletOnce(role: Role, store: VisitStore, port: WalletPort, opts: { waitMs?: number; pollMs?: number }) {
  const waitMs = opts.waitMs ?? DEPLOY_WAIT_MS;
  const pollMs = opts.pollMs ?? 2_000;
  const existing = loadVisit(store).wallets[role];
  if (existing) {
    await waitDeployedOrForget(store, role, port, existing.contractId, waitMs, pollMs);
    return { contractId: existing.contractId };
  }
  let saved: Wallet | undefined;
  const save = (w: Wallet) => {
    // Read the visit again: other steps may have saved while the passkey dialog was open.
    const visit = loadVisit(store);
    saveVisit(store, { ...visit, wallets: { ...visit.wallets, [role]: { contractId: w.contractId, credentialId: w.credentialId } } });
    saved = w;
  };
  let created: Wallet & { deployed?: boolean };
  try {
    created = await port.create(role, save);
  } catch (e) {
    if (!saved) throw e;
    // The port says the deployment did not leave: the wallet the passkey was made for will never exist.
    if (e instanceof WalletDeployError && e.kind === 'failed') {
      forget(store, role);
      throw e;
    }
    // Anything else once the wallet is saved (a lost response, a dropped connection) may have delivered the
    // deployment: wait for the network to say, as for a deployment sent and not seen yet.
    await waitDeployedOrForget(store, role, port, saved.contractId, waitMs, pollMs);
    return { contractId: saved.contractId };
  }
  save(created);
  if (created.deployed === false) await waitDeployedOrForget(store, role, port, created.contractId, waitMs, pollMs);
  return { contractId: created.contractId };
}

async function waitDeployedOrForget(store: VisitStore, role: Role, port: WalletPort, contractId: string, waitMs: number, pollMs: number) {
  const seen = await waitDeployed(port, contractId, waitMs, pollMs);
  if (seen === true) return;
  if (seen === 'unreadable') {
    throw new WalletDeployError('network', 'the network could not be read to check the wallet; it is kept, try again', { cause: lastReadError.get(port) });
  }
  forget(store, role);
  throw new WalletDeployError('timeout', 'the wallet deployment did not appear on the network; try again to create a new one');
}

function forget(store: VisitStore, role: Role) {
  const v = loadVisit(store);
  const wallets = { ...v.wallets };
  delete wallets[role];
  saveVisit(store, { ...v, wallets });
}

const lastReadError = new WeakMap<WalletPort, unknown>();

/** true once deployed; false when the network said «absent» at the end of the wait; 'unreadable' when it could not be read then. */
async function waitDeployed(port: WalletPort, contractId: string, waitMs: number, pollMs: number): Promise<boolean | 'unreadable'> {
  const t0 = Date.now();
  for (;;) {
    let answer: boolean | 'unreadable';
    try {
      answer = await port.isDeployed(contractId);
    } catch (e) {
      lastReadError.set(port, e);
      answer = 'unreadable';
    }
    if (answer === true) return true;
    if (Date.now() - t0 >= waitMs) return answer;
    await new Promise(ok => setTimeout(ok, pollMs));
  }
}

/** What the kit's signAndSubmit and createWallet return, as far as this module reads it. */
export type KitResult = { success: boolean; hash?: string; error?: unknown };

// The kit's failures after a transaction was accepted by the network: its own wait ran out, or it failed on chain.
const AFTER_SEND = /^(Transaction confirmation timed out|Transaction failed on-chain)/;

/**
 * A kit result to the port's contract: the hash of a transaction the network accepted, whatever the kit's wait
 * said; throws when nothing was sent. The kit also returns a hash when the RPC refused the transaction (status
 * ERROR), so the hash alone is not proof. `accepted` is what the port saw the RPC accept (null: nothing); without
 * it, the kit's own failure message decides.
 */
export function sentHashOf(res: KitResult, accepted?: string | null): string {
  if (accepted !== undefined) {
    if (accepted) return accepted;
    throw new Error(res.success ? 'the kit reported success without a transaction the network accepted' : 'nothing was sent', { cause: res.error });
  }
  const hash = res.hash && /^[0-9a-f]{64}$/i.test(res.hash) ? res.hash : undefined;
  const message = res.error instanceof Error ? res.error.message : String(res.error ?? '');
  if (hash && (res.success || AFTER_SEND.test(message))) return hash;
  throw new Error(res.success ? 'the kit reported success without a transaction hash' : 'nothing was sent', { cause: res.error });
}

export type KitConfig = {
  rpcUrl: string;
  networkPassphrase: string;
  accountWasmHash: string;
  webauthnVerifierAddress: string;
  receiptAnchor: string;
  appName: string;
};

/** Kit storage shared by every role in the tab; IndexedDB, as the kit recommends for web apps. */
export type KitStorage = {
  delete(credentialId: string): Promise<void>;
  getSession(): Promise<{ credentialId: string; contractId: string } | null>;
  clearSession(): Promise<void>;
};

/** The part of the kit's credential records the port completes. */
type KitCredentials = {
  getByContract(contractId: string): Promise<{ credentialId: string; creationTransactionHash?: string; deploymentTransactionHash?: string }[]>;
  update(credentialId: string, updates: Record<string, unknown>): Promise<void>;
};

/** The real port: one Smart Account Kit per role, paid by the visit's fee account. Browser only. */
export function kitWalletPort(cfg: KitConfig, feeSecret: string): WalletPort & CallPort {
  type Kit = import('smart-account-kit').SmartAccountKit;
  const kits = new Map<Role, Promise<Kit>>();
  // The kit sends through its own RPC client; wrapping its sendTransaction tells us the hash the moment the
  // network accepts it, before the kit's own confirmation polling (about 10 s) ends, and tells a refused send
  // (status ERROR, which the kit also returns with a hash) from a sent one.
  const sentHooks = new Map<Role, (hash: string) => void>();
  // One IndexedDB storage for every role's kit: the passkey records of the visit live there.
  let storage: Promise<KitCredentials> | undefined;
  const kitStorage = () => (storage ??= import('smart-account-kit').then(m => new m.IndexedDBStorage() as unknown as KitCredentials));
  /**
   * Completes the kit's record of a wallet whose deployment `txHash` confirmed: the creation transaction and
   * ledger are what the kit needs to sign with it later (it checks them against the chain itself). False while
   * the transaction is not confirmed.
   */
  const recordBirth = async (credentialId: string, txHash: string): Promise<boolean> => {
    const { rpc } = await import('@stellar/stellar-sdk');
    const r = await new rpc.Server(cfg.rpcUrl).getTransaction(txHash);
    if (r.status !== 'SUCCESS') return false;
    await (await kitStorage()).update(credentialId, {
      deploymentStatus: 'deployed', deploymentError: undefined, deploymentTransactionHash: txHash, creationTransactionHash: txHash, creationLedger: r.ledger,
    });
    return true;
  };
  /** Completes the record of every passkey of `contractId` that has its deployment hash but not its birth. */
  const completeRecords = async (contractId: string) => {
    for (const c of await (await kitStorage()).getByContract(contractId)) {
      if (!c.creationTransactionHash && c.deploymentTransactionHash) await recordBirth(c.credentialId, c.deploymentTransactionHash);
    }
  };
  const kitFor = (role: Role) => {
    if (!kits.has(role)) {
      kits.set(role, (async () => {
        const { SmartAccountKit, IndexedDBStorage } = await import('smart-account-kit');
        const kit = new SmartAccountKit({
          rpcUrl: cfg.rpcUrl,
          networkPassphrase: cfg.networkPassphrase,
          accountWasmHash: cfg.accountWasmHash,
          webauthnVerifierAddress: cfg.webauthnVerifierAddress,
          deployerSecret: feeSecret,
          storage: (await kitStorage()) as unknown as InstanceType<typeof IndexedDBStorage>,
          indexerUrl: false,
        });
        const rpcClient = kit.rpc as unknown as { sendTransaction(tx: unknown): Promise<{ status: string; hash: string }> };
        const send = rpcClient.sendTransaction.bind(rpcClient);
        rpcClient.sendTransaction = async (tx: unknown) => {
          const r = await send(tx);
          // PENDING (accepted) or DUPLICATE (already accepted); ERROR and TRY_AGAIN_LATER were not accepted.
          if ((r.status === 'PENDING' || r.status === 'DUPLICATE') && r.hash) sentHooks.get(role)?.(r.hash);
          return r;
        };
        return kit;
      })());
    }
    return kits.get(role)!;
  };
  const port: WalletPort & CallPort = {
    async create(role, onCreated) {
      const kit = await kitFor(role);
      // The passkey and the signed deployment first, without sending (the kit records the wallet's birth
      // data now). The address goes into the visit and the deployment's hash into the kit's record before the
      // deployment leaves, so a reload during the wait finds the wallet and can still complete its record.
      const r = await kit.createWallet(cfg.appName, role, { autoSubmit: false });
      if (!r.signedTransaction) throw new Error('the kit returned no signed wallet deployment');
      const { TransactionBuilder } = await import('@stellar/stellar-sdk');
      const tx = TransactionBuilder.fromXDR(r.signedTransaction, cfg.networkPassphrase);
      const deployHash = Array.from(tx.hash(), (b: number) => b.toString(16).padStart(2, '0')).join('');
      await (await kitStorage()).update(r.credentialId, { deploymentTransactionHash: deployHash });
      const wallet = { contractId: r.contractId, credentialId: r.credentialId };
      onCreated?.(wallet);
      let sent: { status: string; hash?: string };
      try {
        sent = await (kit.rpc as unknown as { sendTransaction(t: unknown): Promise<{ status: string; hash?: string }> }).sendTransaction(tx);
      } catch {
        // The request may have reached the network and only its answer was lost: not a refusal. ensureWallet
        // waits up to its 60 s and drops the wallet only if the network says it does not exist.
        return { ...wallet, deployed: false };
      }
      if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
        throw new WalletDeployError('failed', `nothing was sent: the network did not accept the wallet deployment (${sent.status})`);
      }
      // About the kit's own wait (10 reads); past it, ensureWallet keeps waiting up to its 60 s.
      for (let i = 0; i < 10; i++) {
        if (await recordBirth(r.credentialId, deployHash).catch(() => false)) return { ...wallet, deployed: true };
        await new Promise(ok => setTimeout(ok, 1_000));
      }
      return { ...wallet, deployed: false };
    },
    async isDeployed(contractId) {
      const { rpc } = await import('@stellar/stellar-sdk');
      try {
        await new rpc.Server(cfg.rpcUrl).getContractWasmByContractId(contractId);
      } catch (e) {
        // The SDK rejects with { code: 404 } when the network answers that the contract does not exist;
        // anything else is a network that could not be read, and says so.
        if ((e as { code?: number } | null)?.code === 404) return false;
        throw e;
      }
      // Deployed. A record left without its birth (the page was reloaded while the deployment was on its
      // way) is completed now, or the kit would refuse to sign with this wallet; signAnchor tries again.
      await completeRecords(contractId).catch(() => {});
      return true;
    },
    signAnchor(role, wallet, receiptHash, sent) {
      return port.invoke(role, wallet, { contractId: cfg.receiptAnchor, method: 'anchor', args: [{ address: wallet.contractId }, { bytes32: receiptHash }] }, sent);
    },
    async invoke(role, wallet, call, sent) {
      const kit = await kitFor(role);
      if (kit.contractId !== wallet.contractId) {
        await completeRecords(wallet.contractId);
        await kit.connectWallet({ contractId: wallet.contractId, credentialId: wallet.credentialId });
      }
      const { Address, contract, nativeToScVal, xdr } = await import('@stellar/stellar-sdk');
      const encode = (a: CallArg) => ('address' in a ? new Address(a.address).toScVal() : 'bytes32' in a ? xdr.ScVal.scvBytes(hexBytes(a.bytes32)) : nativeToScVal(a.u32, { type: 'u32' }));
      const tx = await contract.AssembledTransaction.build({
        contractId: call.contractId,
        method: call.method,
        args: call.args.map(encode),
        rpcUrl: cfg.rpcUrl,
        networkPassphrase: cfg.networkPassphrase,
        publicKey: kit.deployerPublicKey,
        parseResultXdr: () => null,
      });
      let accepted: string | null = null;
      sentHooks.set(role, (h) => { accepted = h; sent?.(h); });
      try {
        const res = (await kit.signAndSubmit(tx)) as KitResult;
        return { txHash: sentHashOf(res, accepted) };
      } finally {
        sentHooks.delete(role);
      }
    },
  };
  return port;
}

/**
 * «Restart the tour»: removes what the kit keeps in IndexedDB for this visit's wallets (passkey id, public key,
 * address) and its session if it points at one of them, then ends the visit. The passkeys themselves stay in
 * the device: only the person can delete them.
 */
export async function clearVisitStorage(store: VisitStore = sessionStorage, kitStorage?: KitStorage): Promise<void> {
  const storage = kitStorage ?? (new (await import('smart-account-kit')).IndexedDBStorage() as unknown as KitStorage);
  const wallets = Object.values(loadVisit(store).wallets).filter((w): w is Wallet => !!w);
  for (const w of wallets) await storage.delete(w.credentialId);
  const session = await storage.getSession();
  if (session && wallets.some(w => w.credentialId === session.credentialId || w.contractId === session.contractId)) await storage.clearSession();
  resetVisit(store);
}

function hexBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('32 bytes are 64 hex characters');
  return Uint8Array.from(hex.match(/../g)!.map(b => parseInt(b, 16)));
}
