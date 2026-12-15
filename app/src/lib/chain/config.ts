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

/** What browserChain talks to; injected in tests, the real testnet otherwise. */
export type ChainDeps = {
  net?: import('./accounts').AccountsNetwork;
  chain?: import('./anchor').AnchorChain;
  makePort?: (cfg: ChainConfig, feeSecret: string) => import('./wallet').WalletPort;
  readAnchored?: (signer: string, hash: string) => Promise<boolean>;
};

/**
 * The visit's chain operations, bound to this tab's sessionStorage and to testnet. This is what screens
 * call; each function is the module function with the real network injected. The keys of the visit live
 * only in sessionStorage.
 */
export async function browserChain(store: import('./visit').VisitStore = sessionStorage, deps: ChainDeps = {}) {
  const cfg = chainConfig();
  // @ts-expect-error Node runs these TypeScript files directly.
  const accounts = await import('./accounts.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const wallet = await import('./wallet.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const anchor = await import('./anchor.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const { loadVisit } = await import('./visit.ts');
  const net = deps.net ?? accounts.stellarAccountsNetwork(cfg);
  const chain = deps.chain ?? anchor.rpcAnchorChain(cfg);
  const makePort = deps.makePort ?? wallet.kitWalletPort;
  let port: { feeSecret: string; port: import('./wallet').WalletPort } | undefined;
  const walletPort = () => {
    const fee = loadVisit(store).feeAccount;
    if (!fee) throw new Error('the fee account does not exist yet: call ensureFeeAccount first');
    if (!port || port.feeSecret !== fee.secret) port = { feeSecret: fee.secret, port: makePort(cfg, fee.secret) };
    return port.port;
  };
  return {
    config: cfg,
    ensureFeeAccount: () => accounts.ensureFeeAccount(store, net) as Promise<string>,
    createVisitAccounts: () => accounts.createVisitAccounts(store, net) as Promise<{ principal: string; contractor: string; escrowAdmin: string }>,
    ensureWallet: (role: import('./visit').Role) => wallet.ensureWallet(role, store, walletPort()) as Promise<{ contractId: string }>,
    anchorReceipt: (role: import('./visit').Role, hash: string) => anchor.anchorReceipt(role, hash, { store, chain, wallet: walletPort(), timeoutMs: cfg.confirmTimeoutMs }) as Promise<{ tx: string | null }>,
    isAnchored: (signer: string, hash: string) => (deps.readAnchored ?? ((s: string, h: string) => anchor.isAnchored(cfg, s, h)))(signer, hash) as Promise<boolean>,
    reconcilePending: () => anchor.reconcilePending(store, chain),
    /** «Restart the tour»: clears the kit's records of this visit and ends it. */
    clearVisitStorage: () => wallet.clearVisitStorage(store) as Promise<void>,
  };
}
