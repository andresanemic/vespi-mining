import { TrustlessWorkClient } from '@trustless-work/escrow-js';
import { Networks, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';

const ORIGIN = 'https://beta.api.trustlesswork.com';
const NATIVE_XLM = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const TYPE = 'multi-release';
const badRequest = () => Response.json({ error: 'Invalid escrow request' }, { status: 400 });
const unavailable = () => Response.json({ error: 'Escrow service unavailable' }, { status: 502 });
const account = (value: unknown): value is string => typeof value === 'string' && StrKey.isValidEd25519PublicKey(value);
const contract = (value: unknown): value is string => typeof value === 'string' && StrKey.isValidContract(value);
function signedEnvelope(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{1,150000}={0,2}$/.test(value)) return false;
  try {
    return TransactionBuilder.fromXDR(value, Networks.TESTNET).signatures.length > 0;
  } catch {
    return false;
  }
}

export async function handleEscrow(request: Request, options: { apiKey?: string; fetch?: typeof fetch } = {}): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return badRequest();
    body = value as Record<string, unknown>;
  } catch {
    return badRequest();
  }
  const { op, contractId, principal, contractor, admin, platform, resolver, engagementId, signedXdr } = body;
  const apiKey = options.apiKey ?? process.env.TRUSTLESS_WORK_API_KEY_V2;
  if (op !== 'deploy' && op !== 'fund' && op !== 'release' && op !== 'send' && op !== 'get') return badRequest();
  if (!apiKey) return unavailable();

  const rest = new TrustlessWorkClient({ baseURL: ORIGIN, apiKey, timeoutMs: 60_000,
    fetch: (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.origin !== ORIGIN || url.username || url.password) throw new Error('Invalid escrow service URL');
      return (options.fetch ?? fetch)(input, { ...init, redirect: 'error' });
    },
  }).rest;

  try {
    let result: object;
    switch (op) {
      case 'deploy': {
        if (!account(principal) || !account(contractor) || !account(admin) || !account(platform) || !account(resolver)
          || new Set([principal, contractor, admin]).size !== 3
          || typeof engagementId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(engagementId)) return badRequest();
        const built = await rest.deployEscrow({ signer: admin, engagementId, title: 'Monthly crew payment',
          description: 'Vespi Mining testnet demonstration', platformFee: 0,
          roles: { admin, approvers: [principal], serviceProviders: [contractor], platform, releaseSigners: [principal], disputeResolvers: [resolver] },
          milestones: [{ description: 'Monthly crew slots', amount: 100, receiver: contractor, approvalsTarget: 1 }],
          trustline: { symbol: 'XLM', contractId: NATIVE_XLM },
        }, TYPE);
        if (!contract(built.contractId) || typeof built.unsignedXdr !== 'string') return unavailable();
        result = { unsignedXdr: built.unsignedXdr, contractId: built.contractId };
        break;
      }
      case 'fund': {
        if (!contract(contractId) || !account(principal)) return badRequest();
        const { unsignedXdr } = await rest.fundEscrow({ contractId, signer: principal, amount: 100 }, TYPE);
        if (typeof unsignedXdr !== 'string') return unavailable();
        result = { unsignedXdr };
        break;
      }
      case 'release': {
        if (!contract(contractId) || !account(principal)) return badRequest();
        const { unsignedXdr } = await rest.releaseFunds({ contractId, releaseSigner: principal, milestoneIndexes: [0] }, TYPE);
        if (typeof unsignedXdr !== 'string') return unavailable();
        result = { unsignedXdr };
        break;
      }
      case 'send': {
        if (!signedEnvelope(signedXdr)) return badRequest();
        const { txHash } = await rest.sendTransaction(signedXdr);
        if (typeof txHash !== 'string' || !/^[0-9a-f]{64}$/i.test(txHash)) return unavailable();
        result = { hash: txHash };
        break;
      }
      case 'get':
        if (!contract(contractId)) return badRequest();
        result = { escrow: await rest.getEscrow(contractId) };
        break;
    }
    const json = JSON.stringify(result);
    if (json.includes(apiKey) || json.includes(JSON.stringify(apiKey).slice(1, -1))) return unavailable();
    return new Response(json, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch {
    return unavailable();
  }
}
