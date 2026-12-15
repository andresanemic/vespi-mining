// The vendored kernel files are byte-for-byte the ones of commit 77bceb0 (Vespi kernel 0.1.8), not the
// kernel's current tip. The expected digests were computed from the kernel repository with
// `git show 77bceb0:src/<file> | sha256sum`; they are written here, never recomputed from the copy.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const PINNED: Record<string, string> = {
  'receipt.js': '0a443b45967efdf23a6ddaa3abd00361acc87b59297bae94e929b99abe11d69a',
  'zk.js': 'e7885a6ceafe8665212323456b17fd5fac61c1907e361d17da31b56a051b9820',
  'context.js': '8bfd3ca4ceccb57291c34363e7a847147a291fe677bf64c34a543d6ecbcb3e8f',
  'time.js': '3ed3565a3843b62341e61a2de405eab77b8218a37ac4ef1b41d49f4a4718502d',
};
// receipt.js at the kernel's tip differs from 0.1.8; a copy taken from the tip must not pass.
const TIP_RECEIPT = '88ff11a244ea5b7574a17e8a3c284b47753caf5a498af1a235d86fdfcd82a5c2';
const PROVENANCE_LINES = 3;

const folder = new URL('./', import.meta.url);
const withoutProvenance = (file: string) => {
  const lines = readFileSync(new URL(file, folder), 'utf8').split('\n');
  assert.ok(lines.slice(0, PROVENANCE_LINES).every(l => l.startsWith('// ')), `${file} opens with its three provenance lines`);
  return lines.slice(PROVENANCE_LINES).join('\n');
};
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

test('each vendored file matches the SHA-256 of commit 77bceb0', () => {
  for (const [file, digest] of Object.entries(PINNED)) {
    assert.equal(sha256(withoutProvenance(file)), digest, `${file} is not the 77bceb0 copy`);
  }
  assert.notEqual(sha256(withoutProvenance('receipt.js')), TIP_RECEIPT, 'receipt.js was copied from the tip');
});

// LICENSE and NOTICE are copied whole, with no provenance lines; digests from `git show 77bceb0:<file> | sha256sum`.
const PINNED_LEGAL: Record<string, string> = {
  LICENSE: '73ba74dfaa520b49a401b5d21459a8523a146f3b7518a833eea5efa85130bf68',
  NOTICE: 'd99368a86475d17dd3a518b3153a8d3b63e20c805974874bfc6439e992aa910f',
};

test('LICENSE and NOTICE match the SHA-256 of commit 77bceb0', () => {
  for (const [file, digest] of Object.entries(PINNED_LEGAL)) {
    const bytes = readFileSync(new URL(file, folder));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, `${file} is not the 77bceb0 copy`);
  }
});

test('buildReceipt and createZkVerifier load', () => {
  const require = createRequire(import.meta.url);
  const { buildReceipt, computeDigest, verifyReceipt } = require('./receipt.js');
  const { createZkVerifier } = require('./zk.js');
  assert.equal(typeof createZkVerifier, 'function');
  const receipt = buildReceipt({ operation: { id: 'load-check', goal: 'load' }, outcome: { status: 'verified' }, at: '2026-12-07T15:00:00.000Z' });
  assert.match(receipt.digest, /^[0-9a-f]{64}$/);
  assert.equal(computeDigest(receipt), receipt.digest);
  assert.equal(verifyReceipt(receipt).ok, true);
});
