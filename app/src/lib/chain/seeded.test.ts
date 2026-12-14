import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
// @ts-expect-error Node runs these TypeScript files directly.
import { ROLE_OF_STEP, seededStepHash } from './seeded.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';

const SIGNERS = {
  operador: 'GAOX42DDAUMU3ZLTHBZRBGMMYR3ZUMOWO4UZOLRQHT6VPXLRBIBG5Q37',
  instructor: 'GC374FZ6HLILSAQNG5X3TY7UZ4HRGJCLYIVHXK74M4TFZYOZ72R6TVZX',
  jefatura: 'GA6UZSES2CPCQ64Z2PX3I6IAG7JOIHZDEBVD42G6WZJFVOWKEW3KAF5G',
};
const STEP = { certificationId: 'seeded-cert-7', step: 'certify' as const, at: '2026-11-27T15:00:00.000Z' };

test('a seeded step is signed by its role demo account and hashed like any step receipt', () => {
  const { signer, hash } = seededStepHash(STEP, SIGNERS);
  assert.equal(signer, SIGNERS[ROLE_OF_STEP.certify]);
  assert.equal(hash, buildStepReceipt({ ...STEP, signer }).hash);
});

test('the seeded hash of a known step equals the value the seeding script computes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'seed-'));
  try {
    const steps = path.join(dir, 'steps.json');
    writeFileSync(steps, JSON.stringify([STEP]));
    const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../scripts/chain/seed-history.mjs');
    const out = execFileSync(process.execPath, [script, '--steps', steps, '--signers', JSON.stringify(SIGNERS)], { encoding: 'utf8' });
    const row = JSON.parse(out.trim().split('\n')[0]);
    assert.equal(row.receiptHash, seededStepHash(STEP, SIGNERS).hash);
    assert.equal(row.signer, SIGNERS.instructor);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
