// Third-party check of a receipt anchor, with nothing but the public testnet RPC (no app, no keys).
//
// Usage: node verify-anchor.mjs <receipt hash hex> <signer G... or C...> [tx hash]
// Prints one JSON line and exits 0:
//   { anchored, signer, signerKind, txMatches }
// - anchored:   receipt_anchor's anchored(signer, hash): the pair is stored (it outlives the RPC's 7 days of events).
// - signerKind: "passkey-smart-wallet" when the signer is a contract running the OpenZeppelin smart account
//               the demo's passkey wallets use; "demo-account" when it is an ordinary account (G...);
//               "other-contract" otherwise.
// - txMatches:  with a transaction hash, whether that transaction succeeded and carries the anchor event of
//               this pair, ("anchor", signer) -> hash, emitted by receipt_anchor, as a top-level call or
//               nested in crew_gate's issue. Events are filtered by signer: one hash can be anchored by
//               several signers. null without a transaction, or when the RPC no longer keeps it.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Account, Address, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative } from '@stellar/stellar-sdk';
import { DEPLOYMENT } from './lib.mjs';
import { PASSPHRASE, RPC } from './tw.mjs';

/** Wasm hash of the OpenZeppelin stellar-accounts v0.8.0 smart account that Smart Account Kit 0.11.1 deploys. */
export const OZ_SMART_ACCOUNT_WASM = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';

async function rpcCall(method, params) {
  const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
  if (r.error) throw new Error(`${method}: ${JSON.stringify(r.error)}`);
  return r.result;
}

/** Simulates anchored(signer, hash) with a throwaway source account: reading needs no key and no funds. */
export async function isAnchored(anchorId, signer, hashHex) {
  const server = new rpc.Server(RPC);
  const source = new Account(Keypair.random().publicKey(), '0');
  const tx = new TransactionBuilder(source, { fee: '100', networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(anchorId).call('anchored', new Address(signer).toScVal(), nativeToScVal(Buffer.from(hashHex, 'hex'), { type: 'bytes' })))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation: ${sim.error}`);
  return scValToNative(sim.result.retval) === true;
}

/** What kind of signer an address is, read from the network: the SHA-256 of the wasm a contract runs. */
export async function signerKind(address) {
  if (address.startsWith('G')) return 'demo-account';
  const wasm = await new rpc.Server(RPC).getContractWasmByContractId(address);
  const sha = createHash('sha256').update(Buffer.from(wasm)).digest('hex');
  return sha === OZ_SMART_ACCOUNT_WASM ? 'passkey-smart-wallet' : 'other-contract';
}

/** Whether the transaction succeeded and emitted ("anchor", signer) -> hash from the anchor contract. */
export async function txCarriesAnchor(anchorId, signer, hashHex, txHash) {
  const t = await rpcCall('getTransaction', { hash: txHash, xdrFormat: 'json' });
  if (t.status === 'NOT_FOUND') return null;
  if (t.status !== 'SUCCESS') return false;
  const ops = t.resultMetaJson?.v4?.operations ?? [];
  const events = ops.flatMap((o) => o.events ?? []).concat(t.resultMetaJson?.v3?.soroban_meta?.events ?? []);
  return events.some((e) => {
    if (e.contract_id !== anchorId) return false;
    const [t0, t1] = e.body?.v0?.topics ?? [];
    return t0?.symbol === 'anchor' && t1?.address === signer && e.body.v0.data?.bytes === hashHex.toLowerCase();
  });
}

export async function verifyAnchor({ anchorId, hashHex, signer, txHash }) {
  if (!/^[0-9a-fA-F]{64}$/.test(hashHex)) throw new Error('the receipt hash must be 64 hex characters');
  const [anchored, kind, txMatches] = await Promise.all([
    isAnchored(anchorId, signer, hashHex),
    signerKind(signer),
    txHash ? txCarriesAnchor(anchorId, signer, hashHex, txHash) : Promise.resolve(null),
  ]);
  return { anchored, signer, signerKind: kind, txMatches };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [hashHex, signer, txHash] = process.argv.slice(2);
  if (!hashHex || !signer) {
    console.error('usage: node verify-anchor.mjs <receipt hash hex> <signer> [tx hash]');
    process.exit(2);
  }
  const anchorId = process.env.RECEIPT_ANCHOR ?? JSON.parse(readFileSync(DEPLOYMENT, 'utf8')).receiptAnchor;
  console.log(JSON.stringify(await verifyAnchor({ anchorId, hashHex, signer, txHash })));
}
