import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Address, Keypair, Networks, StrKey, Transaction, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import vector from './vectors/vigencia.json' with { type: 'json' };
// @ts-expect-error Node runs these TypeScript files directly.
import { readContext } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { checkOnChain } from './zkverify.ts';

const cfg = {
  rpcUrl: 'https://rpc.invalid',
  networkPassphrase: Networks.TESTNET,
  crewGate: StrKey.encodeContract(Buffer.alloc(32, 0x25)),
};

function invocation(tx: Transaction | Parameters<rpc.Server['simulateTransaction']>[0]) {
  assert.ok(tx instanceof Transaction);
  const op = tx.operations[0];
  assert.equal(op.type, 'invokeHostFunction');
  assert.equal(op.func.type, 'hostFunctionTypeInvokeContract');
  return op.func.value;
}

test('check sends the equipment before the mask in the Soroban invocation', async t => {
  const issuer = Keypair.random().publicKey();
  const gateProof = vector.cases.find(c => c.context === 'gate')!;
  const [,, mask, date,, nullifier] = gateProof.publicSignals;
  const equipment = Number(gateProof.publicSignals[1]);
  const simulate = t.mock.method(rpc.Server.prototype, 'simulateTransaction', async (_tx: Transaction) => ({
    result: { retval: xdr.ScVal.scvBool(true) },
  }));
  assert.equal(await checkOnChain(cfg, {
    issuer, gate: vector.gate, equipo: equipment, mascara: Number(mask), fecha: Number(date), proof: gateProof.proof, nullifier,
  }), true);
  assert.equal(simulate.mock.callCount(), 1);
  const tx = simulate.mock.calls[0].arguments[0];
  const call = invocation(tx);
  assert.equal(Address.fromScAddress(call.contractAddress).toString(), cfg.crewGate);
  assert.equal(String(call.functionName), 'check');
  const [signer, gate, equipo, mascara, fecha, proof, n] = call.args;
  assert.equal(scValToNative(signer), issuer);
  assert.equal(scValToNative(gate), vector.gate);
  assert.equal(scValToNative(equipo), equipment);
  assert.equal(scValToNative(mascara), Number(mask));
  assert.equal(scValToNative(fecha), Number(date));
  const points = scValToNative(proof) as Record<string, Uint8Array>;
  assert.deepEqual(Object.fromEntries(Object.entries(points).map(([key, bytes]) => [key, Buffer.from(bytes).toString('hex')])), gateProof.soroban);
  assert.equal(Buffer.from(scValToNative(n)).toString('hex'), BigInt(nullifier).toString(16).padStart(64, '0'));
});

test('both context reads decode the RPC bytes as big endian', async t => {
  const simulate = t.mock.method(rpc.Server.prototype, 'simulateTransaction', async (tx: Parameters<rpc.Server['simulateTransaction']>[0]) => {
    const call = invocation(tx);
    const [first, second] = call.args;
    const period = String(call.functionName) === 'period_context';
    if (period) assert.equal(Buffer.from(scValToNative(first)).toString('hex'), vector.periodIdHex);
    else {
      assert.equal(String(call.functionName), 'gate_context');
      assert.equal(scValToNative(first), vector.gate);
      assert.equal(scValToNative(second), Number(vector.fechaControl));
    }
    return { result: { retval: xdr.ScVal.scvBytes(Buffer.from(vector.contextsHex[period ? 'period' : 'gate'], 'hex')) } };
  });
  assert.equal(await readContext(cfg, { periodId: vector.periodIdHex }), BigInt(vector.contexts.period));
  assert.equal(await readContext(cfg, { gate: vector.gate, fecha: Number(vector.fechaControl) }), BigInt(vector.contexts.gate));
  assert.equal(simulate.mock.callCount(), 2);
});

test('a transport error while reading the context becomes a named network error', async t => {
  t.mock.method(rpc.Server.prototype, 'simulateTransaction', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(readContext(cfg, { periodId: vector.periodIdHex }), { name: 'ProofError', kind: 'network' });
});
