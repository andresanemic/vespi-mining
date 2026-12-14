// verify-anchor against what is already on testnet: the receipt the deployment check of the demo crew_gate
// anchored through `issue` (so `anchor` is nested), and a passkey smart wallet from the earlier probes.
// The transaction parts depend on the RPC's 7 days of history (until about 2026-12-21); the stored pair does not.
// Run from repo/scripts/chain: node --test verify-anchor.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { DEPLOYMENT, readJson } from './lib.mjs';
import { verifyAnchor } from './verify-anchor.mjs';

const d = readJson(DEPLOYMENT);
const ANCHOR = d.receiptAnchor;
const CHECK_ISSUER = 'GDXCHSUWBCJEYYK7ZIAFTGSRMS7E3QXXPMYKMIUAJDHBW44UY5FSMY6T';
const RECEIPT = createHash('sha256').update(`deploy check ${d.crewGate}`).digest('hex');
const ISSUE_TX = '816272478aaaa535e0ffda447b656a90fc0e830ec5434a706f2a1e1d45c6835b'; // crew_gate.issue -> anchor
const OTHER_TX = 'e8b870f704c405388e1a09ee6acd0b11ad88964218e5b5d65954dda2f0a6fded'; // the audit copy's issue
const PASSKEY_WALLET = 'CASGWELA3JDO6NUBD2S3W36F7QPVIC5M2FSW4ZUWI7VNUZQUJYI522RA'; // Smart Account Kit 0.11.1 wallet

test('the right hash and signer, with the validation transaction where anchor is nested in issue: true', async () => {
  assert.deepEqual(await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: CHECK_ISSUER, txHash: ISSUE_TX }), {
    anchored: true, signer: CHECK_ISSUER, signerKind: 'demo-account', txMatches: true,
  });
});

test('an altered hash: false, also for the transaction', async () => {
  const altered = RECEIPT.slice(0, 63) + (RECEIPT[63] === '0' ? '1' : '0');
  const v = await verifyAnchor({ anchorId: ANCHOR, hashHex: altered, signer: CHECK_ISSUER, txHash: ISSUE_TX });
  assert.equal(v.anchored, false);
  assert.equal(v.txMatches, false);
});

test("another step's transaction does not carry this anchor", async () => {
  const v = await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: CHECK_ISSUER, txHash: OTHER_TX });
  assert.equal(v.anchored, true);
  assert.equal(v.txMatches, false);
});

test('the same hash under another signer is not anchored', async () => {
  const v = await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: PASSKEY_WALLET });
  assert.equal(v.anchored, false);
});

test('the signer kind: an ordinary account is a demo account, a Smart Account Kit wallet is a passkey wallet', async () => {
  assert.equal((await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: CHECK_ISSUER })).signerKind, 'demo-account');
  assert.equal((await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: PASSKEY_WALLET })).signerKind, 'passkey-smart-wallet');
  assert.equal((await verifyAnchor({ anchorId: ANCHOR, hashHex: RECEIPT, signer: d.crewGate })).signerKind, 'other-contract');
});
