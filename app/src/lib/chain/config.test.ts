import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { chainConfig } from './config.ts';

test('the chain configuration is testnet only and names the deployed contracts', () => {
  const c = chainConfig();
  assert.equal(c.networkPassphrase, 'Test SDF Network ; September 2015');
  assert.equal(c.rpcUrl, 'https://soroban-testnet.stellar.org');
  assert.equal(c.friendbotUrl, 'https://friendbot.stellar.org');
  assert.match(c.receiptAnchor, /^C[A-Z2-7]{55}$/);
  assert.match(c.crewGate, /^C[A-Z2-7]{55}$/);
  assert.equal(c.accountWasmHash, 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1');
  assert.match(c.webauthnVerifierAddress, /^C[A-Z2-7]{55}$/);
  assert.equal(c.confirmTimeoutMs, 60_000);
});
