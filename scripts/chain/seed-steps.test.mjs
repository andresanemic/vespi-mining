import assert from 'node:assert/strict';
import { test } from 'node:test';

import { anchorSteps } from './seed-steps.mjs';

const rows = ['a', 'b', 'c'].map((h) => ({ role: 'operador', signer: 'GX', receiptHash: h }));

function fakeChain({ onChain = [], failOn = null, sendsButNotAnchored = null } = {}) {
  const anchored = new Set(onChain);
  const sent = [];
  return {
    sent,
    isAnchored: async (row) => anchored.has(row.receiptHash),
    send: async (row) => {
      sent.push(row.receiptHash);
      if (row.receiptHash === failOn) return { ok: false, hash: null, error: 'simulation failed' };
      if (row.receiptHash !== sendsButNotAnchored) anchored.add(row.receiptHash);
      return { ok: true, hash: `tx-${row.receiptHash}`, status: 'SUCCESS' };
    },
  };
}

test('a failed anchor stops the seeding there and reports it', async () => {
  const chain = fakeChain({ failOn: 'b' });
  const r = await anchorSteps(rows, chain);
  assert.equal(r.ok, false);
  assert.equal(r.failed.receiptHash, 'b');
  assert.deepEqual(chain.sent, ['a', 'b'], 'nothing is sent after the failure');
});

test('a transaction that reports success but leaves the pair unanchored is a failure', async () => {
  const r = await anchorSteps(rows, fakeChain({ sendsButNotAnchored: 'a' }));
  assert.equal(r.ok, false);
  assert.equal(r.failed.receiptHash, 'a');
});

test('a second run after a cut skips the pairs already anchored', async () => {
  const chain = fakeChain({ onChain: ['a', 'b'] });
  const r = await anchorSteps(rows, chain);
  assert.equal(r.ok, true);
  assert.deepEqual(chain.sent, ['c']);
  assert.deepEqual(r.rows.map((x) => x.status), ['already anchored', 'already anchored', 'SUCCESS']);
});
