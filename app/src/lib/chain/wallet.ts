// One passkey smart wallet per role and per visit (Smart Account Kit 0.11.1, OpenZeppelin stellar-accounts
// v0.8.0). The wallet is created the first time its role signs: one touch to create the passkey (the kit
// deploys the wallet), and one touch for each signature after that. The visit's fee account pays every
// transaction and sends it by RPC; no relayer and no server account.
import type { Role, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';

export type Wallet = { contractId: string; credentialId: string };

/** What signs for a role. The browser uses kitWalletPort(); tests use a simulated port. */
export type WalletPort = {
  /** Creates a passkey and deploys its smart wallet; resolves once the wallet is on the ledger. */
  create(role: Role): Promise<Wallet>;
  /** Has the role's passkey sign anchor(wallet, receiptHash) and sends it; resolves with the transaction hash. */
  signAnchor(role: Role, wallet: Wallet, receiptHash: string): Promise<{ txHash: string }>;
};

/** The role's wallet in this visit, created on first use. */
export async function ensureWallet(role: Role, store: VisitStore, port: WalletPort): Promise<{ contractId: string }> {
  const existing = loadVisit(store).wallets[role];
  if (existing) return { contractId: existing.contractId };
  const created = await port.create(role);
  // Read the visit again: other steps may have saved while the passkey dialog was open.
  const visit = loadVisit(store);
  saveVisit(store, { ...visit, wallets: { ...visit.wallets, [role]: { contractId: created.contractId, credentialId: created.credentialId } } });
  return { contractId: created.contractId };
}

export type KitConfig = {
  rpcUrl: string;
  networkPassphrase: string;
  accountWasmHash: string;
  webauthnVerifierAddress: string;
  receiptAnchor: string;
  appName: string;
};

/** The real port: one Smart Account Kit per role, paid by the visit's fee account. Browser only. */
export function kitWalletPort(cfg: KitConfig, feeSecret: string): WalletPort {
  type Kit = import('smart-account-kit').SmartAccountKit;
  const kits = new Map<Role, Promise<Kit>>();
  const kitFor = (role: Role) => {
    if (!kits.has(role)) {
      kits.set(role, (async () => {
        const { SmartAccountKit, IndexedDBStorage } = await import('smart-account-kit');
        return new SmartAccountKit({
          rpcUrl: cfg.rpcUrl,
          networkPassphrase: cfg.networkPassphrase,
          accountWasmHash: cfg.accountWasmHash,
          webauthnVerifierAddress: cfg.webauthnVerifierAddress,
          deployerSecret: feeSecret,
          storage: new IndexedDBStorage(),
        });
      })());
    }
    return kits.get(role)!;
  };
  return {
    async create(role) {
      const kit = await kitFor(role);
      const r = await kit.createWallet(cfg.appName, role, { autoSubmit: true });
      if (!r.submitResult?.success) throw new Error(`wallet deployment failed: ${String(r.submitResult?.error ?? 'unknown')}`);
      return { contractId: r.contractId, credentialId: r.credentialId };
    },
    async signAnchor(role, wallet, receiptHash) {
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
      const res = await kit.signAndSubmit(tx);
      if (!res.success || !res.hash) {
        const err = 'error' in res ? res.error : undefined;
        throw Object.assign(new Error(String(err ?? 'anchor was not submitted')), { cause: err });
      }
      return { txHash: res.hash };
    },
  };
}

function hexBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('a receipt hash is 64 hex characters');
  return Uint8Array.from(hex.match(/../g)!.map(b => parseInt(b, 16)));
}
