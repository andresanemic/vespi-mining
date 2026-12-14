// Shared helpers for the testnet scripts: Trustless Work v2 client, Stellar CLI signing and output scrubbing.
// Testnet only. The Trustless Work key comes from the process environment (node --env-file=...); it is sent
// only to the official v2 host and never printed: every output passes through scrub().
import { execFileSync } from 'node:child_process';
import { TrustlessWorkClient } from '@trustless-work/escrow-js';

export const TW_V2 = 'https://beta.api.trustlesswork.com';
export const RPC = 'https://soroban-testnet.stellar.org';
export const HORIZON = 'https://horizon-testnet.stellar.org';
export const PASSPHRASE = 'Test SDF Network ; September 2015';
export const NATIVE_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

function key() {
  const k = process.env.TRUSTLESS_WORK_API_KEY_V2;
  if (!k) throw new Error('the Trustless Work v2 key is not in the environment (run node with --env-file)');
  return k;
}

/** Removes the Trustless Work key, whole or in parts, and anything shaped like a Stellar secret seed. */
export function scrub(value) {
  let t = typeof value === 'string' ? value : JSON.stringify(value, (_, x) => (typeof x === 'bigint' ? x.toString() : x), 2);
  const k = process.env.TRUSTLESS_WORK_API_KEY_V2;
  if (k) for (const part of [k, ...k.split(/[._-]/)].filter((p) => p.length >= 8)) t = t.split(part).join('<key>');
  return t.replace(/\bS[A-Z2-7]{55}\b/g, '<secret>');
}

export function twClient() {
  return new TrustlessWorkClient({ baseURL: TW_V2, apiKey: key(), timeoutMs: 120000 });
}

/** The Stellar CLI with a given config dir. Secrets stay inside the CLI: it signs, this process never reads them. */
export function cli(configDir) {
  const bin = process.platform === 'win32' ? 'C:/Program Files (x86)/Stellar CLI/stellar.exe' : 'stellar';
  const run = (args, input) =>
    execFileSync(bin, ['--config-dir', configDir, ...args], {
      encoding: 'utf8',
      input,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  return {
    run,
    address: (name) => run(['keys', 'address', name]),
    /** Signs a base64 transaction envelope with an identity of this config dir. */
    sign: (xdr, name) => run(['tx', 'sign', '--sign-with-key', name, '--network', 'testnet'], xdr),
    /** Submits a signed envelope by RPC; returns the CLI's output. */
    send: (xdr) => run(['tx', 'send', '--network', 'testnet'], xdr),
    hash: (xdr) => run(['tx', 'hash', '--network', 'testnet'], xdr),
  };
}

export function plainError(e) {
  const o = { name: e?.name, message: scrub(String(e?.message ?? e)) };
  for (const k of ['status', 'code', 'detail', 'problem', 'body', 'stderr']) if (e?.[k] !== undefined) o[k] = scrub(typeof e[k] === 'string' ? e[k].slice(0, 2000) : e[k]);
  return o;
}

/** Waits for a transaction on the RPC; returns its status and ledger. */
export async function waitTx(hash, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash } }) })).json();
    const s = r.result?.status;
    if (s && s !== 'NOT_FOUND') return { status: s, ledger: r.result.ledger };
    if (Date.now() - t0 > timeoutMs) return { status: 'TIMEOUT' };
    await new Promise((ok) => setTimeout(ok, 2000));
  }
}
