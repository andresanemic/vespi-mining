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
   * Creates a passkey and deploys its smart wallet. `deployed` is false when the deployment was sent but its
   * confirmation was not seen yet; it throws only when nothing was sent.
   */
  create(role: Role): Promise<Wallet & { deployed?: boolean }>;
  /** Whether the wallet contract exists on the network. */
  isDeployed(contractId: string): Promise<boolean>;
  /**
   * Has the role's passkey sign anchor(wallet, receiptHash) and sends it. Calls `onSent` with the transaction
   * hash as soon as it is sent, and resolves with that hash even when the kit's own wait ran out; it throws
   * only when nothing was sent (passkey cancelled, simulation refused).
   */
  signAnchor(role: Role, wallet: Wallet, receiptHash: string, onSent?: (txHash: string) => void): Promise<{ txHash: string }>;
};

/** A deployment that was sent and not seen on the network within the wait; the next attempt can start over. */
export class WalletDeployError extends Error {
  readonly kind: 'timeout' | 'failed';
  constructor(kind: 'timeout' | 'failed', message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.kind = kind;
    this.name = 'WalletDeployError';
  }
}

const inFlight = new WeakMap<VisitStore, Map<Role, Promise<{ contractId: string }>>>();

/**
 * The role's wallet in this visit, created on first use. The wallet is kept in the visit as soon as its
 * deployment is sent, so a retry never makes a second passkey while the first may still land; a deployment
 * that does not appear within 60 s is dropped and the next attempt creates a new one.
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
    if (await waitDeployed(port, existing.contractId, waitMs, pollMs)) return { contractId: existing.contractId };
    forget(store, role);
    throw new WalletDeployError('timeout', 'the wallet deployment did not appear on the network; try again to create a new one');
  }
  const created = await port.create(role);
  // Read the visit again: other steps may have saved while the passkey dialog was open.
  const visit = loadVisit(store);
  saveVisit(store, { ...visit, wallets: { ...visit.wallets, [role]: { contractId: created.contractId, credentialId: created.credentialId } } });
  if (created.deployed === false && !(await waitDeployed(port, created.contractId, waitMs, pollMs))) {
    forget(store, role);
    throw new WalletDeployError('timeout', 'the wallet deployment did not appear on the network; try again to create a new one');
  }
  return { contractId: created.contractId };
}

function forget(store: VisitStore, role: Role) {
  const v = loadVisit(store);
  const wallets = { ...v.wallets };
  delete wallets[role];
  saveVisit(store, { ...v, wallets });
}

async function waitDeployed(port: WalletPort, contractId: string, waitMs: number, pollMs: number): Promise<boolean> {
  const t0 = Date.now();
  for (;;) {
    if (await port.isDeployed(contractId)) return true;
    if (Date.now() - t0 >= waitMs) return false;
    await new Promise(ok => setTimeout(ok, pollMs));
  }
}

/** What the kit's signAndSubmit and createWallet return, as far as this module reads it. */
export type KitResult = { success: boolean; hash?: string; error?: unknown };

/** A kit result to the port's contract: a hash means the transaction was sent, whatever the kit's wait said. */
export function sentHashOf(res: KitResult): string {
  if (res.hash && /^[0-9a-f]{64}$/i.test(res.hash)) return res.hash;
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

/** The real port: one Smart Account Kit per role, paid by the visit's fee account. Browser only. */
export function kitWalletPort(cfg: KitConfig, feeSecret: string): WalletPort {
  type Kit = import('smart-account-kit').SmartAccountKit;
  const kits = new Map<Role, Promise<Kit>>();
  // The kit sends through its own RPC client; wrapping its sendTransaction tells us the hash the moment it
  // leaves, before the kit's own confirmation polling (about 10 s) ends.
  const sentHooks = new Map<Role, (hash: string) => void>();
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
          storage: new IndexedDBStorage(),
          indexerUrl: false,
        });
        const rpcClient = kit.rpc as unknown as { sendTransaction(tx: unknown): Promise<{ status: string; hash: string }> };
        const send = rpcClient.sendTransaction.bind(rpcClient);
        rpcClient.sendTransaction = async (tx: unknown) => {
          const r = await send(tx);
          if (r.status !== 'ERROR' && r.hash) sentHooks.get(role)?.(r.hash);
          return r;
        };
        return kit;
      })());
    }
    return kits.get(role)!;
  };
  return {
    async create(role) {
      const kit = await kitFor(role);
      const r = await kit.createWallet(cfg.appName, role, { autoSubmit: true });
      const res = (r.submitResult ?? { success: false }) as KitResult;
      if (!res.success) {
        // Sent but not seen yet: keep the wallet, ensureWallet waits for it. Nothing sent: no wallet.
        sentHashOf(res);
        return { contractId: r.contractId, credentialId: r.credentialId, deployed: false };
      }
      return { contractId: r.contractId, credentialId: r.credentialId, deployed: true };
    },
    async isDeployed(contractId) {
      const { rpc } = await import('@stellar/stellar-sdk');
      try {
        await new rpc.Server(cfg.rpcUrl).getContractWasmByContractId(contractId);
        return true;
      } catch {
        return false;
      }
    },
    async signAnchor(role, wallet, receiptHash, sent) {
      const kit = await kitFor(role);
      if (kit.contractId !== wallet.contractId) {
        await kit.connectWallet({ contractId: wallet.contractId, credentialId: wallet.credentialId });
      }
      const { Address, contract, xdr } = await import('@stellar/stellar-sdk');
      const tx = await contract.AssembledTransaction.build({
        contractId: cfg.receiptAnchor,
        method: 'anchor',
        args: [new Address(wallet.contractId).toScVal(), xdr.ScVal.scvBytes(hexBytes(receiptHash))],
        rpcUrl: cfg.rpcUrl,
        networkPassphrase: cfg.networkPassphrase,
        publicKey: kit.deployerPublicKey,
        parseResultXdr: () => null,
      });
      if (sent) sentHooks.set(role, sent);
      try {
        const res = (await kit.signAndSubmit(tx)) as KitResult;
        return { txHash: sentHashOf(res) };
      } finally {
        sentHooks.delete(role);
      }
    },
  };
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
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('a receipt hash is 64 hex characters');
  return Uint8Array.from(hex.match(/../g)!.map(b => parseInt(b, 16)));
}
