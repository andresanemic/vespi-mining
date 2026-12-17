import { Account, Address, Contract, Keypair, Networks, Transaction, TransactionBuilder, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import type { CrewNetwork, CrewPeriod } from './crew';
import type { ChainConfig } from './config';
import type { Keypair as VisitKeypair, Month, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { toSoroban } from './formats.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { readContext } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { CONTROL_DATE } from './month.ts';

// @ts-expect-error Node runs these TypeScript files directly.
import { matchesPaymentBuild, parsePaymentEnvelope } from './payment-envelope.ts';
import type { PaymentBuild } from './payment-envelope';

export type EscrowRequest = PaymentBuild
  | { op: 'send'; signedXdr: string; relayAuthorization: string }
  | { op: 'get'; contractId: string };

export type EscrowResponse = { unsignedXdr: string; contractId?: string; relayAuthorization: string; escrowAuthorization?: string } | { hash: string } | { escrow: unknown };
export type EscrowApi = (request: EscrowRequest) => Promise<EscrowResponse>;
export const escrowApi: EscrowApi = async body => {
  const res = await fetch('/api/escrow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`The escrow service could not ${body.op} (HTTP ${res.status})`);
  return await res.json() as EscrowResponse;
};

type AccountRole = 'principal' | 'contractor' | 'escrowAdmin';
type EscrowState = { milestones: { released: boolean; approvals: { approval_count: number; target: number } }[] };
type Checkpoint = NonNullable<Month['paymentTx']>;
const releases = new WeakMap<VisitStore, Promise<{ tx: string }>>();

const u32 = (n: number) => xdr.ScVal.scvU32(n);
const address = (value: string) => new Address(value).toScVal();
const bytes = (value: Uint8Array) => xdr.ScVal.scvBytes(value as never);
const hex = (value: string) => bytes(Uint8Array.from(value.match(/../g) ?? [], b => parseInt(b, 16)));
const toHex = (value: Uint8Array) => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
const field = (value: string) => hex(BigInt(value).toString(16).padStart(64, '0'));
const symbol = (value: string) => xdr.ScVal.scvSymbol(value);
const entry = (key: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: symbol(key), val });

function mapEntries(map: xdr.ScVal) {
  if (map.type !== 'scvMap') throw new Error('The escrow response is not a map');
  return map.map ?? [];
}

function replaceField(map: xdr.ScVal, key: string, value: xdr.ScVal) {
  const entries = mapEntries(map);
  if (!entries.some(e => scValToNative(e.key) === key)) throw new Error(`The escrow response is missing ${key}`);
  return xdr.ScVal.scvMap(entries.map(e => scValToNative(e.key) === key ? entry(key, value) : e));
}

function mapField(map: xdr.ScVal, key: string): xdr.ScVal {
  const value = mapEntries(map).find(e => scValToNative(e.key) === key)?.val;
  if (!value) throw new Error(`The escrow response is missing ${key}`);
  return value;
}

export function stellarPayments(config: ChainConfig, store: VisitStore, options: { api?: EscrowApi; onTransaction?: (operation: string, hash: string) => void } = {}) {
  if (config.networkPassphrase !== Networks.TESTNET) throw new Error('Payments run on Stellar testnet only');
  const api = options.api ?? escrowApi;
  const server = new rpc.Server(config.rpcUrl, { timeout: Math.min(config.confirmTimeoutMs, 15_000) });
  const gate = () => new Contract(config.crewGate);
  const network = { fee: '100', networkPassphrase: Networks.TESTNET };
  const getVisit = () => loadVisit(store);

  function publicAccounts() {
    const accounts = getVisit().accounts;
    if (!accounts) throw new Error('The visit accounts do not exist yet');
    return accounts;
  }

  function setCheckpoint(checkpoint: Checkpoint | undefined) {
    const visit = getVisit();
    if (!visit.month) throw new Error('The visit ended');
    saveVisit(store, { ...visit, month: { ...visit.month, paymentTx: checkpoint } });
  }

  async function read(contractId: string, method: string, ...args: xdr.ScVal[]): Promise<xdr.ScVal> {
    const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), network)
      .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(30).build();
    const simulation = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(simulation) || !simulation.result) throw new Error(`Could not read ${method}`);
    return simulation.result.retval;
  }

  async function prepare(account: VisitKeypair, operation: xdr.Operation) {
    const source = await server.getAccount(account.publicKey);
    const tx = new TransactionBuilder(source, network).addOperation(operation).setTimeout(45).build();
    return server.prepareTransaction(tx);
  }

  async function confirm(checkpoint: Checkpoint, via: 'service' | 'rpc') {
    const deadline = Date.now() + config.confirmTimeoutMs;
    let result = await server.getTransaction(checkpoint.hash);
    if (result.status === 'NOT_FOUND' && Date.now() <= checkpoint.expiresAt) {
      try {
        if (via === 'service' && checkpoint.relayAuthorization) {
          await api({ op: 'send', signedXdr: checkpoint.xdr, relayAuthorization: checkpoint.relayAuthorization });
        }
        else await server.sendTransaction(new Transaction(checkpoint.xdr, Networks.TESTNET));
      } catch {
        // The response can be lost after submission. The ledger decides whether this envelope landed.
      }
    }
    while (result.status === 'NOT_FOUND' && Date.now() < deadline && result.latestLedgerCloseTime * 1000 <= checkpoint.expiresAt) {
      await new Promise(resolve => setTimeout(resolve, 1200));
      result = await server.getTransaction(checkpoint.hash);
    }
    if (result.status === 'SUCCESS') return result;
    if (result.status === 'FAILED' || result.latestLedgerCloseTime * 1000 > checkpoint.expiresAt) setCheckpoint(undefined);
    throw new Error(`Payment transaction ${checkpoint.operation} ${result.status === 'FAILED' ? 'failed' : 'was not confirmed'}`);
  }

  async function execute(operation: string, role: AccountRole, via: 'service' | 'rpc', build: (account: VisitKeypair) => Promise<{ tx: Transaction; escrow?: string; relayAuthorization?: string; escrowAuthorization?: string }>) {
    let checkpoint = getVisit().month?.paymentTx;
    if (checkpoint && checkpoint.operation !== operation) throw new Error(`Payment is waiting for ${checkpoint.operation}`);
    if (!checkpoint) {
      const account = publicAccounts()[role];
      const { tx, escrow, relayAuthorization, escrowAuthorization } = await build(account);
      if (tx.source !== account.publicKey || tx.signatures.length > 0 || tx.operations.length !== 1) throw new Error('Unexpected unsigned payment transaction');
      const expiresAt = Number(tx.timeBounds?.maxTime) * 1000;
      if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) throw new Error('The payment transaction has no usable expiry');
      tx.sign(Keypair.fromSecret(account.secret));
      checkpoint = { operation, hash: toHex(tx.hash()), xdr: tx.toXDR(), expiresAt, escrow, relayAuthorization, escrowAuthorization };
      setCheckpoint(checkpoint);
    }
    const result = await confirm(checkpoint, via);
    options.onTransaction?.(operation, checkpoint.hash);
    return { checkpoint, result };
  }

  const call = (operation: string, role: AccountRole, op: xdr.Operation) =>
    execute(operation, role, 'rpc', async account => ({ tx: await prepare(account, op) }));

  function byService(body: PaymentBuild, role: AccountRole) {
    const checkpoint = getVisit().month?.paymentTx;
    if (checkpoint?.operation === body.op && !checkpoint.relayAuthorization && Date.now() <= checkpoint.expiresAt) {
      // Older visits already hold the signed envelope. Validate its scope before resuming via Stellar RPC.
      const tx = parsePaymentEnvelope(checkpoint.xdr);
      const escrow = body.op === 'deploy' ? checkpoint.escrow : body.contractId;
      if (!tx || !escrow || !matchesPaymentBuild(tx, body, escrow)) {
        throw new Error('Unexpected signed payment transaction');
      }
    }
    return execute(body.op, role, 'service', async () => {
      const response = await api(body);
      if (!('unsignedXdr' in response)) throw new Error('The escrow service returned no transaction');
      const escrow = body.op === 'deploy' ? response.contractId : body.contractId;
      const tx = parsePaymentEnvelope(response.unsignedXdr);
      if (!tx || !escrow || !matchesPaymentBuild(tx, body, escrow)) throw new Error('Unexpected unsigned payment transaction');
      if (!/^[0-9a-f]{64}$/.test(response.relayAuthorization)) throw new Error('The escrow service returned no relay authorization');
      return { tx, escrow, relayAuthorization: response.relayAuthorization, escrowAuthorization: response.escrowAuthorization };
    });
  }

  const crew: CrewNetwork = {
    async root(issuer) {
      const v = scValToNative(await read(config.crewGate, 'current_root', address(issuer))) as Uint8Array | null | undefined;
      return v ? BigInt(`0x${toHex(v)}`) : null;
    },
    context: periodId => readContext(config, { periodId }),
    async submissionCounted(periodId, nullifier) {
      const key = xdr.ScVal.scvVec([symbol('Nullifier'), hex(periodId), field(nullifier)]);
      const ledgerKey = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
        contract: Address.fromString(config.crewGate).toScAddress(), key, durability: xdr.ContractDataDurability.persistent,
      }));
      return (await server.getLedgerEntries(ledgerKey)).entries.length > 0;
    },
    async submit(periodId, proof, nullifier) {
      const { a, b, c } = toSoroban(proof);
      const value = xdr.ScVal.scvMap([entry('a', bytes(a)), entry('b', bytes(b)), entry('c', bytes(c))]);
      await call(`submit:${nullifier}`, 'contractor', gate().call('submit', hex(periodId), value, field(nullifier)));
    },
    async period(periodId) {
      return scValToNative(await read(config.crewGate, 'period', hex(periodId))) as CrewPeriod;
    },
    async approve(periodId, role) {
      await call('approve', role, gate().call('approve', hex(periodId)));
    },
  };

  async function readEscrow(contractId: string): Promise<EscrowState> {
    return scValToNative(await read(contractId, 'get_escrow')) as EscrowState;
  }

  async function releaseOnce(): Promise<{ tx: string }> {
    const month = getVisit().month;
    if (month?.releaseTx) return { tx: month.releaseTx };
    if (month?.step !== 'done' || !month.escrow || !month.periodId) throw new Error('Create the month before releasing payment');
    const status = await crew.period(month.periodId);
    if (!status.approved) throw new Error('The payment must be approved before release');
    const { checkpoint } = await byService({ op: 'release', contractId: month.escrow, principal: publicAccounts().principal.publicKey,
      escrowAuthorization: month.escrowAuthorization }, 'principal');
    const latest = getVisit();
    if (latest.month?.periodId !== month.periodId) throw new Error('The visit changed during release');
    saveVisit(store, { ...latest, month: { ...latest.month, approved: true, released: true, releaseTx: checkpoint.hash, paymentTx: undefined } });
    return { tx: checkpoint.hash };
  }

  return {
    crew,
    async deploy() {
      const { principal, contractor, escrowAdmin } = publicAccounts();
      const { checkpoint } = await byService({
        op: 'deploy', principal: principal.publicKey, contractor: contractor.publicKey, admin: escrowAdmin.publicKey,
        engagementId: `month-${escrowAdmin.publicKey}`,
      }, 'escrowAdmin');
      const visit = getVisit();
      if (!visit.month || visit.month.paymentTx?.hash !== checkpoint.hash) throw new Error('The visit changed during deployment');
      saveVisit(store, { ...visit, month: { ...visit.month, escrowAuthorization: checkpoint.escrowAuthorization } });
      return checkpoint.escrow!;
    },
    async setApprover(contractId: string) {
      const escrow = new Contract(contractId);
      const properties = await read(contractId, 'get_escrow');
      const roles = replaceField(mapField(properties, 'roles'), 'approvers', xdr.ScVal.scvVec([address(config.crewGate)]));
      await call('approver', 'escrowAdmin', escrow.call('update_escrow', address(publicAccounts().escrowAdmin.publicKey), replaceField(properties, 'roles', roles)));
    },
    async openPeriod(month: Month, issuer: string) {
      if (!month.escrow) throw new Error('The month has no escrow');
      const { result } = await call('period', 'principal', gate().call('open_period', address(publicAccounts().principal.publicKey), address(issuer),
        u32(month.equipo), u32(month.mascara), u32(CONTROL_DATE), u32(month.cupos), address(month.escrow), u32(0)));
      if (!result.returnValue) throw new Error('No period was returned by the network');
      return toHex(scValToNative(result.returnValue) as Uint8Array);
    },
    async fund(contractId: string) {
      const month = getVisit().month;
      if (month?.escrow !== contractId) throw new Error('The escrow does not belong to the visit');
      await byService({ op: 'fund', contractId, principal: publicAccounts().principal.publicKey,
        escrowAuthorization: month.escrowAuthorization }, 'principal');
    },
    release(): Promise<{ tx: string }> {
      const pending = releases.get(store);
      if (pending) return pending;
      const release = releaseOnce().finally(() => releases.delete(store));
      releases.set(store, release);
      return release;
    },
    async refreshPayment() {
      const month = getVisit().month;
      if (!month?.periodId || !month.escrow) return;
      const [period, escrow] = await Promise.all([crew.period(month.periodId), readEscrow(month.escrow)]);
      const visit = getVisit();
      if (visit.month?.periodId !== month.periodId) return;
      saveVisit(store, { ...visit, month: { ...visit.month, counted: Math.max(visit.month.counted, period.count),
        approved: visit.month.approved || period.approved, released: visit.month.released || escrow.milestones[0].released } });
    },
  };
}
