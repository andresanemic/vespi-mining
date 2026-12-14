// End-to-end test against the crew_gate and receipt_anchor deployed on testnet (deployment.json), with a real
// Trustless Work v2 escrow whose sole approver is crew_gate. Testnet only; it creates and funds its own test
// accounts in the Stellar CLI config dir and never writes a key anywhere else.
//
// Run from repo/scripts/chain:
//   CHAIN_CONFIG_DIR=<stellar config dir> node --env-file=<the app's .env.local> --test testnet.test.mjs
// Optional: CHAIN_EVIDENCE=<file.json> writes the hashes and measurements of the run there.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { DEPLOYMENT, circuit, contracts, escrowWithApprover, fundEscrow, readJson } from './lib.mjs';
import { RPC, cli, twClient, waitTx } from './tw.mjs';
import { verifyAnchor } from './verify-anchor.mjs';

const CFG = process.env.CHAIN_CONFIG_DIR;
if (!CFG) throw new Error('set CHAIN_CONFIG_DIR to the Stellar CLI config dir with the testnet identities');
const d = readJson(DEPLOYMENT);
const GATE = d.crewGate;
const ANCHOR = d.receiptAnchor;
const run = Date.now().toString(36);
const names = {
  issuer: `t-${run}-issuer`, principal: `t-${run}-principal`, principal2: `t-${run}-principal2`,
  contractor: `t-${run}-contractor`, admin: `t-${run}-admin`,
};
const evidence = { at: new Date().toISOString(), crewGate: GATE, receiptAnchor: ANCHOR, run, steps: {} };
const sc = cli(CFG);
const { call, send } = contracts(CFG);
const tw = twClient();
let c, who, A, C, D;

const sha = (s) => createHash('sha256').update(s).digest('hex');
const contractError = (r) => /Error\(Contract, #(\d+)\)/.exec(r.error ?? '')?.[1];

/** Instructions the transaction declared (the CLI sets them from its simulation) and the fee it paid. */
async function resources(hash) {
  const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash, xdrFormat: 'json' } }) })).json();
  const tx = r.result?.envelopeJson?.tx?.tx;
  return {
    instructions: tx?.ext?.v1?.resources?.instructions ?? null,
    resourceFee: tx?.ext?.v1?.resource_fee ?? null,
    fee: r.result?.resultJson?.fee_charged ?? null,
  };
}

before(async () => {
  for (const n of Object.values(names)) sc.run(['keys', 'generate', n, '--network', 'testnet', '--fund']);
  who = Object.fromEntries(Object.entries(names).map(([k, n]) => [k, sc.address(n)]));
  const roles = (principal) => ({ admin: names.admin, principal, contractor: names.contractor, platform: 'escrow-platform', resolver: 'escrow-resolver' });
  A = await escrowWithApprover(tw, CFG, roles(names.principal), GATE, { milestones: 2 });
  C = await escrowWithApprover(tw, CFG, roles(names.principal), GATE);
  D = await escrowWithApprover(tw, CFG, roles(names.principal2), GATE);
  evidence.escrows = { A: A.id, C: C.id, D: D.id };
  c = await circuit();
});

after(async () => {
  if (c) await c.terminate();
  if (process.env.CHAIN_EVIDENCE) writeFileSync(process.env.CHAIN_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
});

const open = (owner, escrow, hito, cupos) =>
  send(GATE, names[owner], 'open_period', { owner: who[owner], issuer: who.issuer, equipo: 1, mascara: 15, fecha_control: 20261207, cupos, escrow, hito });
const proveFor = (i, tree, escrow, hito) => c.prove(i, tree, c.periodContext(GATE, escrow, hito));
const submit = (period, p) => send(GATE, names.contractor, 'submit', { period, proof: p.proof, nullifier: p.nullifier });

test('crew_gate on testnet: the payment cycle, revocation, the anchor check and simultaneous openings', async (t) => {
  let periodA0, periodA1, issueTx, openTx;

  await t.test('before any root, submit fails with NoRoot', async () => {
    const o = await open('principal', A.id, 0, 2);
    assert.equal(o.status, 'SUCCESS', o.error);
    periodA0 = o.result;
    openTx = o.hash;
    assert.equal(periodA0, c.periodId(A.id, 0), 'the period id is sha256(escrow || milestone)');
    const p = await proveFor(0, c.tree, A.id, 0);
    const r = await submit(periodA0, p);
    assert.equal(r.ok, false);
    assert.equal(contractError(r), '1', r.error); // NoRoot
    evidence.steps.openA0 = o.hash;
  });

  await t.test('issue publishes the root and anchors the receipt; a third party verifies the pair', async () => {
    const receipt = sha(`testnet validation receipt ${run}`);
    const r = await send(GATE, names.issuer, 'issue', { issuer: who.issuer, new_root: c.rootHex, receipt_hash: receipt });
    assert.equal(r.status, 'SUCCESS', r.error);
    issueTx = r.hash;
    assert.equal(call(GATE, names.issuer, 'current_root', { issuer: who.issuer }, { send: false }), c.rootHex);
    const v = await verifyAnchor({ anchorId: ANCHOR, hashHex: receipt, signer: who.issuer, txHash: issueTx });
    assert.deepEqual(v, { anchored: true, signer: who.issuer, signerKind: 'demo-account', txMatches: true }, 'anchor nested in issue');
    const altered = receipt.slice(0, 63) + (receipt[63] === '0' ? '1' : '0');
    const va = await verifyAnchor({ anchorId: ANCHOR, hashHex: altered, signer: who.issuer, txHash: issueTx });
    assert.equal(va.anchored, false, 'an altered hash is not anchored');
    assert.equal(va.txMatches, false, 'nor carried by the transaction');
    const vo = await verifyAnchor({ anchorId: ANCHOR, hashHex: receipt, signer: who.issuer, txHash: openTx });
    assert.equal(vo.txMatches, false, 'another transaction does not carry it');
    const vs = await verifyAnchor({ anchorId: ANCHOR, hashHex: receipt, signer: who.principal });
    assert.equal(vs.anchored, false, 'another signer did not anchor it');
    // A direct anchor by an ordinary account: what a seeded demo signature is.
    const direct = sha(`testnet seeded step ${run}`);
    const a = await send(ANCHOR, names.principal, 'anchor', { signer: who.principal, receipt_hash: direct });
    assert.equal(a.status, 'SUCCESS', a.error);
    assert.deepEqual(await verifyAnchor({ anchorId: ANCHOR, hashHex: direct, signer: who.principal, txHash: a.hash }), { anchored: true, signer: who.principal, signerKind: 'demo-account', txMatches: true });
    evidence.steps.issue = issueTx;
    evidence.steps.directAnchor = a.hash;
  });

  await t.test('a valid proof counts one; its instructions are recorded', async () => {
    const p = await proveFor(0, c.tree, A.id, 0);
    const r = await submit(periodA0, p);
    assert.equal(r.status, 'SUCCESS', r.error);
    assert.equal(r.result, 1);
    const again = await submit(periodA0, p);
    assert.equal(contractError(again), '6', again.error); // NullifierUsed
    evidence.steps.submit = { hash: r.hash, ...(await resources(r.hash)) };
  });

  await t.test('release before approval is refused by the service', async () => {
    const f = await fundEscrow(tw, CFG, A.id, names.principal, 1);
    assert.equal(f.status, 'SUCCESS');
    evidence.steps.fundA = f.hash;
    await assert.rejects(tw.rest.releaseFunds({ contractId: A.id, releaseSigner: who.principal, milestoneIndexes: [0] }, 'multi-release'), /pending approvals|ESCROW_NOT_COMPLETED/);
  });

  await t.test('after revoking leaf 0, its proofs stop counting and the other leaf counts on the new root', async () => {
    const o = await open('principal', A.id, 1, 1);
    assert.equal(o.status, 'SUCCESS', o.error);
    periodA1 = o.result;
    const oldA1 = await proveFor(0, c.tree, A.id, 1); // made on the root before the revocation
    const oldMate = await proveFor(1, c.tree, A.id, 0);
    const rv = await send(GATE, names.issuer, 'revoke', { issuer: who.issuer, index: 0, new_root: c.rootAfterRevoking0Hex });
    assert.equal(rv.status, 'SUCCESS', rv.error);
    assert.equal(call(GATE, names.issuer, 'is_revoked', { issuer: who.issuer, index: 0 }, { send: false }), true);
    const r1 = await submit(periodA1, oldA1);
    assert.equal(contractError(r1), '7', r1.error); // InvalidProof: the revoked leaf's proof
    const r2 = await submit(periodA0, oldMate);
    assert.equal(contractError(r2), '7', r2.error); // InvalidProof: a proof on the old root
    const mate = await proveFor(1, c.revoked0, A.id, 0);
    const r3 = await submit(periodA0, mate);
    assert.equal(r3.status, 'SUCCESS', r3.error);
    assert.equal(r3.result, 2);
    evidence.steps.revoke = rv.hash;
    evidence.steps.submitAfterRevoke = r3.hash;
  });

  await t.test('approve: crew_gate approves the milestone on the real escrow, and then the release goes through', async () => {
    const r = await send(GATE, names.contractor, 'approve', { period: periodA0 });
    assert.equal(r.status, 'SUCCESS', r.error);
    const e = call(A.id, names.admin, 'get_escrow', {}, { send: false });
    assert.deepEqual(e.milestones[0].approvals.approved_by, [GATE]);
    const again = await send(GATE, names.contractor, 'approve', { period: periodA0 });
    assert.equal(contractError(again), '9', again.error); // AlreadyApproved
    const rel = await tw.rest.releaseFunds({ contractId: A.id, releaseSigner: who.principal, milestoneIndexes: [0] }, 'multi-release');
    const signed = sc.sign(rel.unsignedXdr, names.principal);
    const hash = sc.hash(signed);
    await tw.rest.sendTransaction(signed);
    const released = await waitTx(hash);
    assert.equal(released.status, 'SUCCESS');
    evidence.steps.approve = r.hash;
    evidence.steps.release = hash;
  });

  await t.test('two periods opened at the same time on different escrows both go through', async () => {
    const args = (owner, escrow) => ['--config-dir', CFG, 'contract', 'invoke', '--id', GATE, '--source-account', names[owner], '--network', 'testnet', '--', 'open_period',
      '--owner', who[owner], '--issuer', who.issuer, '--equipo', '1', '--mascara', '15', '--fecha_control', '20261207', '--cupos', '3', '--escrow', escrow, '--hito', '0'];
    const bin = process.platform === 'win32' ? 'C:/Program Files (x86)/Stellar CLI/stellar.exe' : 'stellar';
    const go = (a) => new Promise((ok) => {
      const p = spawn(bin, a);
      let out = '', err = '';
      p.stdout.on('data', (x) => (out += x));
      p.stderr.on('data', (x) => (err += x));
      p.on('close', (code) => ok({ code, out: out.trim(), hash: /Signing transaction: ([0-9a-f]{64})/.exec(err)?.[1] ?? null, err: err.split('\n').filter((l) => /error/i.test(l)).join(' ') }));
    });
    const [x, y] = await Promise.all([go(args('principal', C.id)), go(args('principal2', D.id))]);
    const ledger = async (h) => (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash: h } }) })).json()).result;
    const [lx, ly] = await Promise.all([ledger(x.hash), ledger(y.hash)]);
    evidence.steps.simultaneous = { C: { hash: x.hash, status: lx?.status, ledger: lx?.ledger }, D: { hash: y.hash, status: ly?.status, ledger: ly?.ledger } };
    assert.equal(x.code, 0, x.err);
    assert.equal(y.code, 0, y.err);
    assert.equal(lx.status, 'SUCCESS');
    assert.equal(ly.status, 'SUCCESS');
  });
});
