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
  registry?: import('./registry').RegistryChain;
  /** The real port also signs crew_gate calls (CallPort); a port without invoke serves everything but the registry. */
  makePort?: (cfg: ChainConfig, feeSecret: string) => import('./wallet').WalletPort & Partial<import('./wallet').CallPort>;
  /** Other copies of the two contracts on testnet (the audit copy, a test deployment); the network does not change. */
  contracts?: { receiptAnchor: string; crewGate: string };
  readAnchored?: (signer: string, hash: string) => Promise<boolean>;
  payment?: { api?: import('./escrow').EscrowApi; roles?: { platform: string; resolver: string }; onTransaction?: (operation: string, hash: string) => void };
  proofArtifacts?: { wasm: string; zkey: string };
};

/**
 * The visit's chain operations, bound to this tab's sessionStorage and to testnet. This is what screens
 * call; each function is the module function with the real network injected. The keys of the visit live
 * only in sessionStorage.
 */
export async function browserChain(store: import('./visit').VisitStore = sessionStorage, deps: ChainDeps = {}) {
  const cfg = { ...chainConfig(), ...(deps.contracts ?? {}) };
  // @ts-expect-error Node runs these TypeScript files directly.
  const accounts = await import('./accounts.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const wallet = await import('./wallet.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const anchor = await import('./anchor.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const { loadVisit } = await import('./visit.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const registry = await import('./registry.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const credential = await import('./credential.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const escrow = await import('./escrow.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const { createMonth } = await import('./month.ts');
  // @ts-expect-error Node runs these TypeScript files directly.
  const { crewPayments } = await import('./crew.ts');
  const net = deps.net ?? accounts.stellarAccountsNetwork(cfg);
  const chain = deps.chain ?? anchor.rpcAnchorChain(cfg);
  const makePort = deps.makePort ?? wallet.kitWalletPort;
  const registryChain = deps.registry ?? registry.rpcRegistryChain(cfg, chain);
  const payments = escrow.stellarPayments(cfg, store, deps.payment);
  const crew = crewPayments(store, payments.crew, deps.proofArtifacts);
  let port: { feeSecret: string; port: import('./wallet').WalletPort & Partial<import('./wallet').CallPort> } | undefined;
  const walletPort = () => {
    const fee = loadVisit(store).feeAccount;
    if (!fee) throw new Error('the fee account does not exist yet: call ensureFeeAccount first');
    if (!port || port.feeSecret !== fee.secret) port = { feeSecret: fee.secret, port: makePort(cfg, fee.secret) };
    return port.port;
  };
  const callPort = () => {
    const p = walletPort();
    if (typeof p.invoke !== 'function') throw new Error('this wallet port cannot sign crew_gate calls');
    return p as import('./wallet').WalletPort & import('./wallet').CallPort;
  };
  return {
    config: cfg,
    ensureFeeAccount: () => accounts.ensureFeeAccount(store, net) as Promise<string>,
    createVisitAccounts: () => accounts.createVisitAccounts(store, net) as Promise<{ principal: string; contractor: string; escrowAdmin: string }>,
    createMonth: (slots: import('./month').Slots, onStep: (step: import('./visit').MonthStep) => void) => createMonth(slots, onStep, {
      store, accounts: () => accounts.createVisitAccounts(store, net), deploy: payments.deploy, setApprover: payments.setApprover,
      openPeriod: payments.openPeriod, fund: payments.fund, demoProofs: crew.sendDemoProofs,
    }),
    sendProofs: crew.sendProofs,
    requestApproval: crew.requestApproval,
    release: payments.release,
    refreshPayment: payments.refreshPayment,
    ensureWallet: (role: import('./visit').Role) => wallet.ensureWallet(role, store, walletPort()) as Promise<{ contractId: string }>,
    anchorReceipt: (role: import('./visit').Role, hash: string) => anchor.anchorReceipt(role, hash, { store, chain, wallet: walletPort(), timeoutMs: cfg.confirmTimeoutMs }) as Promise<{ tx: string | null }>,
    isAnchored: (signer: string, hash: string) => (deps.readAnchored ?? ((s: string, h: string) => anchor.isAnchored(cfg, s, h)))(signer, hash) as Promise<boolean>,
    reconcilePending: () => anchor.reconcilePending(store, chain),
    /** When the operator signs a request of this visit: her device creates the credential's secret; only the commitment comes back. */
    requestSecret: (certificationId: string) => credential.requestSecret(store, certificationId) as { commitment: string },
    /** The jefatura validates: one signature that issues (a request of this visit) or only anchors (seeded, or equipment off the catalog). */
    validateCertification: (input: { certificationId: string; equipo: string; programa: import('./visit').Programa }) =>
      registry.validateCertification(input, { store, chain: registryChain, wallet: callPort(), crewGate: cfg.crewGate, timeoutMs: cfg.confirmTimeoutMs }) as Promise<import('./registry').Validated>,
    /** Annul: revokes the credential on crew_gate, or { kind: 'app-only' } for a certification without one. */
    revokeCredential: (certificationId: string) =>
      registry.revokeCredential(certificationId, { store, chain: registryChain, wallet: callPort(), crewGate: cfg.crewGate, timeoutMs: cfg.confirmTimeoutMs }) as Promise<{ tx: string | null; root: string } | { kind: 'app-only' }>,
    /** A credential's state on the chain from the issuer, index and certification id of a verify link; needs no visit. */
    chainStatus: (issuer: string, index: number, certificationId: string) => registry.chainStatus(issuer, index, registryChain, certificationId) as Promise<'valid' | 'revoked' | 'none' | 'unreachable'>,
    verifyLink: credential.verifyLink as (certNumber: string, issuer: string, index: number) => string,
    parseVerifyLink: credential.parseVerifyLink as (search: string) => { certNumber: string; issuer?: string; index?: number } | null,
    /** The operator's circuit inputs for a credential of this visit (or a demo crew member's), for the proof. */
    proofInputsOf: (certificationId: string) => credential.proofInputsOf(loadVisit(store), certificationId) as ReturnType<typeof import('./credential').proofInputsOf>,
    /** «Restart the tour»: clears the kit's records of this visit and ends it. */
    clearVisitStorage: () => wallet.clearVisitStorage(store) as Promise<void>,
  };
}
