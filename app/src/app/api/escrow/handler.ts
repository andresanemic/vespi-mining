import { TrustlessWorkClient } from '@trustless-work/escrow-js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { Keypair, StrKey, type Transaction } from '@stellar/stellar-sdk';
import deployment from '../../../lib/chain/deployment.json' with { type: 'json' };
// @ts-expect-error Node runs these TypeScript files directly.
import { matchesPaymentBuild, NATIVE_XLM, parsePaymentEnvelope } from '../../../lib/chain/payment-envelope.ts';
import type { PaymentBuild } from '../../../lib/chain/payment-envelope';

const ORIGIN = 'https://beta.api.trustlesswork.com';
const TYPE = 'multi-release';
const badRequest = () => Response.json({ error: 'Invalid escrow request' }, { status: 400 });
const unavailable = () => Response.json({ error: 'Escrow service unavailable' }, { status: 502 });
const account = (value: unknown): value is string => typeof value === 'string' && StrKey.isValidEd25519PublicKey(value);
const contract = (value: unknown): value is string => typeof value === 'string' && StrKey.isValidContract(value);
const WINDOW_MS = 60_000;
const REQUESTS_PER_WINDOW = 30;
const MAX_ADDRESSES = 4096;
const clients = new Map<string, { calls: number; expires: number }>();

function rateLimit(request: Request): Response | undefined {
  const forwarded = request.headers.get('x-forwarded-for')?.trim() ?? '';
  const address = isIP(forwarded) ? forwarded : 'unknown';
  const now = Date.now();
  for (const [key, bucket] of clients) {
    if (bucket.expires > now) break;
    clients.delete(key);
  }
  let bucket = clients.get(address);
  if (!bucket && clients.size < MAX_ADDRESSES) {
    bucket = { calls: 0, expires: now + WINDOW_MS };
    clients.set(address, bucket);
  }
  if (!bucket || bucket.calls >= REQUESTS_PER_WINDOW) return Response.json({ error: 'Too many escrow requests' }, {
    status: 429, headers: { 'retry-after': String(Math.max(1, Math.ceil(((bucket?.expires ?? now + WINDOW_MS) - now) / 1000))) },
  });
  bucket.calls++;
}

function authorization(apiKey: string, scope: 'escrow' | 'transaction', ...values: string[]) {
  return createHmac('sha256', apiKey).update(JSON.stringify(['vespi-mining-testnet', scope, ...values])).digest('hex');
}

function authorized(value: unknown, expected: string) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
    && timingSafeEqual(Buffer.from(value, 'hex'), Buffer.from(expected, 'hex'));
}

const hashOf = (tx: Transaction) => Buffer.from(tx.hash()).toString('hex');
const isLive = (tx: Transaction) => Number(tx.timeBounds?.maxTime) * 1000 > Date.now();

function buildResult(apiKey: string, request: PaymentBuild, escrow: string, unsignedXdr: unknown) {
  const tx = parsePaymentEnvelope(unsignedXdr);
  if (!tx || tx.signatures.length || !isLive(tx) || !matchesPaymentBuild(tx, request, escrow)) throw new Error('Unexpected escrow transaction');
  return { unsignedXdr, relayAuthorization: authorization(apiKey, 'transaction', hashOf(tx)) };
}

export async function handleEscrow(request: Request, options: { apiKey?: string; fetch?: typeof fetch } = {}): Promise<Response> {
  const limited = rateLimit(request);
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return badRequest();
    body = value as Record<string, unknown>;
  } catch {
    return badRequest();
  }
  const { op, contractId, principal, contractor, admin, engagementId, signedXdr, relayAuthorization, escrowAuthorization } = body;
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

  const belongsToVisit = async (escrow: string, payer: string) => {
    if (authorized(escrowAuthorization, authorization(apiKey, 'escrow', escrow, payer))) return true;
    if (escrowAuthorization !== undefined) return false;
    // Visits started before relay authorizations can recover through the official escrow index.
    const { escrow: indexed } = await rest.getEscrow(escrow);
    const snapshot = indexed?.snapshot;
    const roles = snapshot?.roles;
    return indexed?.network === 'testnet' && indexed.contractId === escrow && indexed.type === TYPE
      && snapshot?.title === 'Monthly crew payment' && snapshot.engagementId === 'month-' + roles?.admin
      && roles?.platform === deployment.escrowPlatform && 'releaseSigners' in roles
      && roles.releaseSigners?.length === 1 && roles.releaseSigners[0] === payer
      && roles.disputeResolvers?.length === 1 && roles.disputeResolvers[0] === deployment.escrowResolver;
  };

  try {
    let result: object;
    switch (op) {
      case 'deploy': {
        if (!account(principal) || !account(contractor) || !account(admin)
          || new Set([principal, contractor, admin]).size !== 3
          || typeof engagementId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(engagementId)) return badRequest();
        const built = await rest.deployEscrow({ signer: admin, engagementId, title: 'Monthly crew payment',
          description: 'Vespi Mining testnet demonstration', platformFee: 0,
          roles: { admin, approvers: [principal], serviceProviders: [contractor], platform: deployment.escrowPlatform,
            releaseSigners: [principal], disputeResolvers: [deployment.escrowResolver] },
          milestones: [{ description: 'Monthly crew slots', amount: 100, receiver: contractor, approvalsTarget: 1 }],
          trustline: { symbol: 'XLM', contractId: NATIVE_XLM },
        }, TYPE);
        if (!contract(built.contractId) || typeof built.unsignedXdr !== 'string') return unavailable();
        result = { ...buildResult(apiKey, { op, admin, principal, contractor, engagementId }, built.contractId, built.unsignedXdr),
          contractId: built.contractId, escrowAuthorization: authorization(apiKey, 'escrow', built.contractId, principal) };
        break;
      }
      case 'fund':
      case 'release': {
        if (!contract(contractId) || !account(principal) || !await belongsToVisit(contractId, principal)) return badRequest();
        const { unsignedXdr } = op === 'fund'
          ? await rest.fundEscrow({ contractId, signer: principal, amount: 100 }, TYPE)
          : await rest.releaseFunds({ contractId, releaseSigner: principal, milestoneIndexes: [0] }, TYPE);
        result = buildResult(apiKey, { op, contractId, principal }, contractId, unsignedXdr);
        break;
      }
      case 'send': {
        const tx = parsePaymentEnvelope(signedXdr);
        if (typeof signedXdr !== 'string' || !tx || tx.signatures.length !== 1 || !isLive(tx)
          || !authorized(relayAuthorization, authorization(apiKey, 'transaction', hashOf(tx)))
          || !Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature)) return badRequest();
        const { txHash } = await rest.sendTransaction(signedXdr);
        if (typeof txHash !== 'string' || txHash.toLowerCase() !== hashOf(tx)) return unavailable();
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
