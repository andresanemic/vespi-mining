import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt, stepFields } from './receipts.ts';

const input = {
  step: 'validate' as const,
  certificationId: 'cert-visit-1',
  signer: 'CBIETTLG7HMSS4QHXPQYX52ASTPXLWHOQ37HSXL44NWHRXDDIDUVSANT',
  at: '2026-12-07T15:00:00.000Z',
};

test('a step receipt has exactly four fields and no name, RUT or comment bytes', () => {
  const { receipt, hash } = buildStepReceipt(input);
  assert.deepEqual(stepFields(receipt), input);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, receipt.digest);
  // A person's data never reaches the receipt: the case's name, RUT and a comment are absent from its bytes.
  const bytes = JSON.stringify(receipt);
  for (const personal of ['Eliana', 'Rojas', '12.345.678-9', '123456789', 'comentario', 'brecha']) {
    assert.ok(!bytes.includes(personal), personal);
  }
  // Nothing beyond the four fields varies with the input: the rest are the kernel's fixed values.
  const other = buildStepReceipt({ step: 'request', certificationId: 'x', signer: 'GAOX42DDAUMU3ZLTHBZRBGMMYR3ZUMOWO4UZOLRQHT6VPXLRBIBG5Q37', at: '2026-11-20T15:00:00.000Z' }).receipt;
  const strip = (r: Record<string, unknown>) => { const { operation, action, decidedBy, at, digest, ...rest } = r; return rest; };
  assert.deepEqual(strip(other), strip(receipt));
});

test('changing any field changes the hash', () => {
  const base = buildStepReceipt(input).hash;
  assert.equal(buildStepReceipt({ ...input }).hash, base, 'the same four fields give the same hash');
  const changes = [
    { step: 'certify' as const },
    { certificationId: 'cert-visit-2' },
    { signer: 'CASGWELA3JDO6NUBD2S3W36F7QPVIC5M2FSW4ZUWI7VNUZQUJYI522RA' },
    { at: '2026-12-07T15:00:00.001Z' },
  ];
  const seen = new Set([base]);
  for (const change of changes) {
    const h = buildStepReceipt({ ...input, ...change }).hash;
    assert.ok(!seen.has(h), JSON.stringify(change));
    seen.add(h);
  }
});

test('a step outside request, certify and validate is refused', () => {
  assert.throws(() => buildStepReceipt({ ...input, step: 'approve' as never }), /step/);
});
