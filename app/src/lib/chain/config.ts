// Where the chain lives for this app: Stellar testnet only. The contract addresses come from deployment.json,
// which the deployment scripts write; the passkey wallet constants are those of Smart Account Kit 0.11.1 with
// OpenZeppelin stellar-accounts v0.8.0 on testnet.
import deployment from './deployment.json' with { type: 'json' };

export type ChainConfig = {
  networkPassphrase: string;
  rpcUrl: string;
  friendbotUrl: string;
  receiptAnchor: string;
  crewGate: string;
  /** Wasm of the OpenZeppelin stellar-accounts v0.8.0 smart account the kit deploys. */
  accountWasmHash: string;
  /** WebAuthn (secp256r1) verifier contract the smart accounts use on testnet. */
  webauthnVerifierAddress: string;
  /** Longest wait for a network confirmation before a step reopens. */
  confirmTimeoutMs: number;
  appName: string;
};

const TESTNET = 'Test SDF Network ; September 2015';

export function chainConfig(): ChainConfig {
  if (deployment.networkPassphrase !== TESTNET) throw new Error('this demo runs on Stellar testnet only');
  if (!deployment.receiptAnchor || !deployment.crewGate) throw new Error('deployment.json does not name both contracts');
  return {
    networkPassphrase: TESTNET,
    rpcUrl: deployment.rpcUrl,
    friendbotUrl: 'https://friendbot.stellar.org',
    receiptAnchor: deployment.receiptAnchor,
    crewGate: deployment.crewGate,
    accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
    webauthnVerifierAddress: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
    confirmTimeoutMs: 60_000,
    appName: 'Vespi Mining',
  };
}

/**
 * The visit's chain operations, bound to this tab's sessionStorage and to testnet. This is what screens
 * call; each function is the module function with the real network injected.
 */
export async function browserChain(store: import('./visit').VisitStore = sessionStorage) {
  const cfg = chainConfig();
  // @ts-expect-error Node runs these TypeScript files directly.
  const accounts = await import('./accounts.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const wallet = await import('./wallet.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const anchor = await import('./anchor.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const { loadVisit } = await import('./visit.ts');
  const net = accounts.stellarAccountsNetwork(cfg);
  const chain = anchor.rpcAnchorChain(cfg);
  const port = () => {
    const fee = loadVisit(store).feeAccount;
    if (!fee) throw new Error('the fee account does not exist yet: call ensureFeeAccount first');
    return wallet.kitWalletPort(cfg, fee.secret);
  };
  return {
    config: cfg,
    ensureFeeAccount: () => accounts.ensureFeeAccount(store, net) as Promise<string>,
    createVisitAccounts: () => accounts.createVisitAccounts(store, net) as Promise<{ principal: string; contractor: string; escrowAdmin: string }>,
    ensureWallet: (role: import('./visit').Role) => wallet.ensureWallet(role, store, port()) as Promise<{ contractId: string }>,
    anchorReceipt: (role: import('./visit').Role, hash: string) => anchor.anchorReceipt(role, hash, { store, chain, wallet: port(), timeoutMs: cfg.confirmTimeoutMs }) as Promise<{ tx: string | null }>,
    isAnchored: (signer: string, hash: string) => anchor.isAnchored(cfg, signer, hash) as Promise<boolean>,
    reconcilePending: () => anchor.reconcilePending(store, chain),
  };
}
