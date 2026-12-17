import { Address, Networks, StrKey, Transaction, TransactionBuilder, scValToNative, type xdr } from '@stellar/stellar-sdk';
import deployment from './deployment.json' with { type: 'json' };

export const NATIVE_XLM = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
export const ESCROW_FACTORY = 'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W';
const MONTHLY_AMOUNT = 1_000_000_000n;

export type PaymentBuild =
  | { op: 'deploy'; admin: string; principal: string; contractor: string; engagementId: string }
  | { op: 'fund' | 'release'; contractId: string; principal: string; escrowAuthorization?: string };

export function parsePaymentEnvelope(value: unknown): Transaction | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{1,150000}={0,2}$/.test(value)) return;
  try {
    const tx = TransactionBuilder.fromXDR(value, Networks.TESTNET);
    return tx instanceof Transaction && contractCall(tx) ? tx : undefined;
  } catch {
    return;
  }
}

function contractCall(tx: Transaction) {
  const [op] = tx.operations;
  if (tx.operations.length !== 1 || op?.type !== 'invokeHostFunction' || (op.source && op.source !== tx.source)
    || op.func.type !== 'hostFunctionTypeInvokeContract') return;
  const call = op.func.invokeContract;
  if (call.contractAddress.type !== 'scAddressTypeContract') return;
  return { call, auth: op.auth ?? [] };
}

function invokes(call: xdr.InvokeContractArgs, contractId: string, method: string) {
  return Address.fromScAddress(call.contractAddress).toString() === contractId && String(call.functionName) === method;
}

function authorizes(invocation: xdr.SorobanAuthorizedInvocation | undefined, contractId: string, method: string) {
  return invocation?.function.type === 'sorobanAuthorizedFunctionTypeContractFn'
    && invokes(invocation.function.contractFn, contractId, method);
}

export function matchesPaymentBuild(tx: Transaction, request: PaymentBuild, escrow: string) {
  const details = contractCall(tx);
  if (!details || !StrKey.isValidContract(escrow)) return false;
  const { call, auth } = details;
  const [entry] = auth;
  if (auth.length !== 1 || entry.credentials.type !== 'sorobanCredentialsSourceAccount') return false;
  const root = entry.rootInvocation;
  if (root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
    || root.function.contractFn.toXDR('base64') !== call.toXDR('base64')) return false;
  const [child] = root.subInvocations;
  if (child?.subInvocations.length || root.subInvocations.length > 1) return false;
  if (request.op === 'deploy') {
    if (tx.source !== request.admin || !invokes(call, ESCROW_FACTORY, 'tw_new_multi_release_escrow')
      || !authorizes(child, escrow, 'initialize_escrow')) return false;
    const [admin, , , init, properties] = call.args.map(scValToNative);
    const settings = Array.isArray(properties) && properties.length === 1 ? properties[0] : undefined;
    return admin === request.admin && init === 'initialize_escrow' && settings?.engagement_id === request.engagementId
      && settings.roles?.admin === request.admin && settings.roles?.platform === deployment.escrowPlatform
      && only(settings.roles?.dispute_resolvers, deployment.escrowResolver)
      && only(settings.roles?.approvers, request.principal) && only(settings.roles?.release_signers, request.principal)
      && only(settings.roles?.service_providers, request.contractor) && settings.platform_fee === 0
      && settings.trustline?.address === NATIVE_XLM && settings.milestones?.length === 1
      && settings.milestones[0]?.amount === MONTHLY_AMOUNT && settings.milestones[0]?.receiver === request.contractor;
  }
  if (tx.source !== request.principal || escrow !== request.contractId) return false;
  const [principal, , value] = call.args.map(scValToNative);
  if (principal !== request.principal) return false;
  if (request.op === 'release') return invokes(call, escrow, 'release_funds') && only(value, 0) && !child;
  if (!invokes(call, escrow, 'fund_escrow') || value !== MONTHLY_AMOUNT
    || !child || child.function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
    || !authorizes(child, NATIVE_XLM, 'transfer')) return false;
  const [payer, recipient, amount] = child.function.contractFn.args.map(scValToNative);
  return payer === request.principal && recipient === escrow && amount === MONTHLY_AMOUNT;
}

const only = (value: unknown, expected: unknown) => Array.isArray(value) && value.length === 1 && value[0] === expected;
