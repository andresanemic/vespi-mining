// Escrow roles probe (testnet, Trustless Work v2). Answers, before the payment screens are built:
// which escrow roles can be fixed demo addresses shared by every visit (platform, dispute resolver),
// which roles may share an account, whether the escrow admin can make a contract the sole approver
// with update_escrow on the network, before and after funding, and whether the service's indexer
// reflects transactions sent by RPC instead of its send-transaction route.
//
// Usage (from repo/scripts/chain):
//   node --env-file=<path to the app's .env.local> escrow-roles-probe.mjs <stellar config dir> <out dir> <contract approver C...>
// The config dir holds the testnet identities escrow-platform, escrow-resolver, probe-admin,
// probe-principal and probe-contractor; the CLI signs with them and this process never reads a secret.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NATIVE_SAC, cli, plainError, scrub, twClient, waitTx } from './tw.mjs';

const [configDir, outDir, contractApprover] = process.argv.slice(2);
if (!configDir || !outDir || !/^C[A-Z2-7]{55}$/.test(contractApprover ?? '')) {
  console.error('usage: node --env-file=<.env.local> escrow-roles-probe.mjs <config dir> <out dir> <contract approver C...>');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const sc = cli(configDir);
const tw = twClient();
const T = 'multi-release';
const who = Object.fromEntries(['escrow-platform', 'escrow-resolver', 'probe-admin', 'probe-principal', 'probe-contractor'].map((n) => [n, sc.address(n)]));
const log = [];
const note = (step, data) => {
  const entry = { step, at: new Date().toISOString(), ...data };
  log.push(entry);
  console.log(scrub(entry));
};

function body(overrides = {}) {
  const roles = {
    approvers: [who['probe-principal']],
    serviceProviders: [who['probe-contractor']],
    platform: who['escrow-platform'],
    releaseSigners: [who['probe-principal']],
    disputeResolvers: [who['escrow-resolver']],
    admin: who['probe-admin'],
    ...(overrides.roles ?? {}),
  };
  return {
    signer: overrides.signer ?? roles.admin,
    engagementId: `roles-probe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Demo month (testnet probe)',
    description: 'Testnet probe with fictitious data',
    platformFee: 0,
    roles,
    milestones: [{ description: 'Crew slots for the month', amount: 2, receiver: who['probe-contractor'], approvalsTarget: 1 }],
    trustline: { symbol: 'XLM', contractId: NATIVE_SAC },
  };
}

async function build(label, b) {
  try {
    const r = await tw.rest.deployEscrow(b, T);
    note(`build: ${label}`, { accepted: true, contractId: r.contractId ?? null });
    return r;
  } catch (e) {
    note(`build: ${label}`, { accepted: false, error: plainError(e) });
    return null;
  }
}

/** Signs an unsigned envelope with an identity and sends it by the service or by RPC. */
async function submit(label, unsignedXdr, signer, via) {
  const signed = sc.sign(unsignedXdr, signer);
  const hash = sc.hash(signed);
  try {
    if (via === 'service') {
      const r = await tw.rest.sendTransaction(signed);
      note(`${label} (sent by the service)`, { hash, response: { status: r.status, message: r.message, contractId: r.contractId ?? null } });
    } else {
      sc.send(signed);
      note(`${label} (sent by RPC)`, { hash });
    }
  } catch (e) {
    note(`${label} (sent by ${via})`, { hash, error: plainError(e) });
  }
  const chain = await waitTx(hash);
  note(`${label}: on chain`, { hash, ...chain });
  return { hash, ...chain };
}

async function readByService(label, contractId) {
  try {
    const e = await tw.rest.getEscrow(contractId);
    const pick = (x) => ({
      approvers: x?.roles?.approvers ?? x?.approvers,
      platform: x?.roles?.platform ?? x?.platform,
      disputeResolvers: x?.roles?.disputeResolvers ?? x?.disputeResolvers,
      balance: x?.balance,
      anomalies: x?.anomalies,
      milestones: (x?.milestones ?? []).map((m) => ({ approvals: m.approvalCount ?? m.approvals, approvedBy: m.approvedBy, released: m.released })),
    });
    note(`service reads: ${label}`, { escrow: pick(e?.data ?? e) });
  } catch (err) {
    note(`service reads: ${label}`, { error: plainError(err) });
  }
}

/** Reads the escrow from the network and makes `approvers` the given list, signed by the escrow admin, by RPC. */
function updateApprovers(label, contractId, approvers) {
  try {
    const current = JSON.parse(sc.run(['contract', 'invoke', '--id', contractId, '--source-account', 'probe-admin', '--network', 'testnet', '--send=no', '--', 'get_escrow']));
    current.roles.approvers = approvers;
    const out = sc.run([
      'contract', 'invoke', '--id', contractId, '--source-account', 'probe-admin', '--network', 'testnet', '--',
      'update_escrow', '--admin_address', who['probe-admin'], '--escrow_properties', JSON.stringify(current),
    ]);
    const after = JSON.parse(sc.run(['contract', 'invoke', '--id', contractId, '--source-account', 'probe-admin', '--network', 'testnet', '--send=no', '--', 'get_escrow']));
    note(label, { accepted: true, approversOnChain: after.roles.approvers, cli: out.slice(0, 300) });
    return true;
  } catch (e) {
    note(label, { accepted: false, error: plainError(e) });
    return false;
  }
}

// 1. Which role combinations the service builds (build only, nothing signed).
await build('platform and resolver are fixed demo addresses, as the demo will use them', body());
await build('platform and resolver are the same address', body({ roles: { disputeResolvers: [who['escrow-platform']] } }));
await build('the escrow admin is also the principal', body({ roles: { admin: who['probe-principal'] } }));
await build('the escrow admin is also the platform', body({ roles: { admin: who['escrow-platform'] } }));
await build('the principal is approver, release signer and the funder', body());
await build('a contract as approver (expected: refused by the service)', body({ roles: { approvers: [contractApprover] } }));

// 2. Two real escrows with the same fixed platform and resolver: one deployed through the service's
//    send-transaction route, one by RPC.
// Built one after the other: both are signed by the admin, so the second needs the next sequence number.
const e1 = await build('escrow 1', body());
const d1 = e1 && (await submit('deploy escrow 1', e1.unsignedXdr, 'probe-admin', 'service'));
const e2 = await build('escrow 2, same fixed platform and resolver', body());
const d2 = e2 && (await submit('deploy escrow 2', e2.unsignedXdr, 'probe-admin', 'rpc'));
const id1 = e1?.contractId, id2 = e2?.contractId;
note('escrow ids', { escrow1: id1, escrow2: id2 });
await new Promise((ok) => setTimeout(ok, 8000));
if (d1?.status === 'SUCCESS') await readByService('escrow 1 after a deploy sent by the service', id1);
if (d2?.status === 'SUCCESS') await readByService('escrow 2 after a deploy sent by RPC', id2);

// 3. Escrow 1: the admin makes the contract the sole approver before funding, then the principal funds
//    through the service. Escrow 2: funded first by RPC, then the admin tries the same change.
if (d1?.status === 'SUCCESS') {
  updateApprovers('escrow 1: admin sets the contract as sole approver before funding (update_escrow by RPC)', id1, [contractApprover]);
  try {
    const f = await tw.rest.fundEscrow({ contractId: id1, signer: who['probe-principal'], amount: 2 }, T);
    await submit('escrow 1: principal funds after the approver change', f.unsignedXdr, 'probe-principal', 'service');
  } catch (e) {
    note('escrow 1: fund after the approver change', { error: plainError(e) });
  }
  try {
    await tw.rest.releaseFunds({ contractId: id1, releaseSigner: who['probe-principal'], milestoneIndexes: [0] }, T);
    note('escrow 1: release without approval', { refused: false });
  } catch (e) {
    note('escrow 1: release without approval', { refused: true, error: plainError(e) });
  }
  await new Promise((ok) => setTimeout(ok, 8000));
  await readByService('escrow 1 after the RPC approver change and the funding', id1);
}
if (d2?.status === 'SUCCESS') {
  try {
    const f = await tw.rest.fundEscrow({ contractId: id2, signer: who['probe-principal'], amount: 2 }, T);
    await submit('escrow 2: principal funds', f.unsignedXdr, 'probe-principal', 'rpc');
  } catch (e) {
    note('escrow 2: fund', { error: plainError(e) });
  }
  updateApprovers('escrow 2: admin sets the contract as sole approver after funding (update_escrow by RPC)', id2, [contractApprover]);
  await new Promise((ok) => setTimeout(ok, 8000));
  await readByService('escrow 2 after funding by RPC and the approver change', id2);
}

const summary = { at: new Date().toISOString(), accounts: who, contractApprover, escrow1: id1, escrow2: id2, viewer: [id1, id2].filter(Boolean).map((id) => `https://viewer.trustlesswork.com/${id}?network=testnet`), log };
const file = path.join(outDir, `escrow-roles-probe-${Date.now()}.json`);
writeFileSync(file, scrub(summary) + '\n');
console.log('wrote', file);
