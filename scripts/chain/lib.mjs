// Shared pieces of the testnet scripts: paths, contract calls through the Stellar CLI, the proofs the
// circuit makes for a given crew_gate address, and Trustless Work escrows with crew_gate as approver.
// Testnet only. Secrets stay in the CLI's config dir; this process only names identities.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NATIVE_SAC, cli, plainError, scrub, waitTx } from './tw.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
export const DEPLOYMENT = path.join(REPO, 'app', 'src', 'lib', 'chain', 'deployment.json');
export const VECTORS = path.join(REPO, 'app', 'src', 'lib', 'chain', 'vectors', 'vigencia.json');
export const VK_FILE = path.join(REPO, 'circuits', 'keys', 'verification_key.json');
export const TTL = 1_000_000;

export const sha256File = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** The verification key the constructor takes, as the CLI reads it (hex strings), checked against its file. */
export function verificationKeyArg() {
  const v = readJson(VECTORS);
  const fileSha = sha256File(VK_FILE);
  if (v.vkSha256 !== fileSha) throw new Error(`vectors vkSha256 ${v.vkSha256} != verification_key.json ${fileSha}`);
  return { json: JSON.stringify(v.soroban.vk), vkSha256: fileSha };
}

/** Contract calls through the CLI, signed by a named identity of the config dir. */
export function contracts(configDir) {
  const sc = cli(configDir);
  const args = (o) => Object.entries(o).flatMap(([k, v]) => [`--${k}`, typeof v === 'string' ? v : JSON.stringify(v)]);
  /** Simulates (send = false) or sends a call; returns the parsed result and, when sent, the hash. */
  function call(id, source, fn, params = {}, { send = true } = {}) {
    const out = sc.run(['contract', 'invoke', '--id', id, '--source-account', source, '--network', 'testnet', `--send=${send ? 'yes' : 'no'}`, '--', fn, ...args(params)]);
    let result;
    try { result = out === '' ? null : JSON.parse(out); } catch { result = out; }
    return result;
  }
  /** Sends a call and returns { result, hash, status, ledger } by reading the CLI's log for the hash. */
  async function send(id, source, fn, params = {}) {
    const bin = process.platform === 'win32' ? 'C:/Program Files (x86)/Stellar CLI/stellar.exe' : 'stellar';
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(bin, ['--config-dir', configDir, 'contract', 'invoke', '--id', id, '--source-account', source, '--network', 'testnet', '--', fn, ...args(params)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const hash = /Signing transaction: ([0-9a-f]{64})/.exec(r.stderr)?.[1] ?? /Transaction hash is ([0-9a-f]{64})/.exec(r.stderr)?.[1] ?? null;
    let result = r.stdout.trim();
    try { result = result === '' ? null : JSON.parse(result); } catch { /* keep text */ }
    if (r.status !== 0) return { ok: false, hash, error: scrub(r.stderr.split('\n').filter((l) => /error|Error/.test(l)).join('\n').slice(0, 1500)) };
    return { ok: true, hash, result, ...(hash ? await waitTx(hash) : {}) };
  }
  return { sc, call, send };
}

// --- Proofs for a deployed crew_gate, made with the circuit's own scripts and served artifacts.

const CIRCUITS = path.join(REPO, 'circuits', 'scripts');
const circuitsRequire = createRequire(path.join(CIRCUITS, 'lib.mjs'));

export async function circuit() {
  const lib = await import(pathToFileURL(path.join(CIRCUITS, 'lib.mjs')).href);
  const fixture = await import(pathToFileURL(path.join(CIRCUITS, 'fixture.mjs')).href);
  const formats = await import(pathToFileURL(path.join(CIRCUITS, 'formats.mjs')).href);
  const snarkjs = circuitsRequire('snarkjs');
  const creds = await fixture.demoCredentials();
  const tree = await fixture.demoTree(creds);
  const revoked0 = await lib.buildTree(creds.map((c, i) => (i === 0 ? 0n : c.leaf)));
  const hex32 = (v) => lib.fieldToHex32(v);
  /** A proof by credential `i` against `t` for `contexto`; returns the CLI arguments for submit or check. */
  async function prove(i, t, contexto) {
    const inputs = lib.stringify(await fixture.inputsFor(creds[i], t, contexto));
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(inputs, lib.paths.served.wasm, lib.paths.served.zkey);
    return { proof: formats.toSorobanProof(proof), nullifier: hex32(BigInt(publicSignals[5])), publicSignals };
  }
  return {
    lib,
    tree,
    revoked0,
    rootHex: hex32(tree.root),
    rootAfterRevoking0Hex: hex32(revoked0.root),
    periodId: (escrow, hito) => lib.periodIdOf(escrow, hito).toString('hex'),
    periodContext: (crewGate, escrow, hito) => lib.periodContext(crewGate, lib.periodIdOf(escrow, hito)),
    gateContext: (crewGate, gate, fecha) => lib.gateContext(crewGate, gate, fecha),
    prove,
    terminate: () => lib.terminateCurves(),
  };
}

// --- A Trustless Work v2 escrow whose sole approver is a contract (set on the network before funding).

/**
 * Deploys a multi-release escrow through the service (admin, principal and contractor are identities of the
 * config dir), makes `approver` its sole approver with update_escrow, and returns its id. Funding is separate.
 */
export async function escrowWithApprover(tw, configDir, names, approver, { amount = 1, milestones = 1 } = {}) {
  const sc = cli(configDir);
  const who = Object.fromEntries(Object.entries(names).map(([k, n]) => [k, sc.address(n)]));
  const body = {
    signer: who.admin,
    engagementId: `vespi-mining-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Demo month (testnet)',
    description: 'Testnet test with fictitious data',
    platformFee: 0,
    roles: { approvers: [who.principal], serviceProviders: [who.contractor], platform: who.platform, releaseSigners: [who.principal], disputeResolvers: [who.resolver], admin: who.admin },
    milestones: Array.from({ length: milestones }, (_, i) => ({ description: `Crew slots, part ${i + 1}`, amount, receiver: who.contractor, approvalsTarget: 1 })),
    trustline: { symbol: 'XLM', contractId: NATIVE_SAC },
  };
  const built = await tw.rest.deployEscrow(body, 'multi-release');
  const signed = sc.sign(built.unsignedXdr, names.admin);
  const hash = sc.hash(signed);
  await tw.rest.sendTransaction(signed);
  const deployed = await waitTx(hash);
  if (deployed.status !== 'SUCCESS') throw new Error(`escrow deploy ${hash}: ${deployed.status}`);
  const id = built.contractId;
  const current = JSON.parse(sc.run(['contract', 'invoke', '--id', id, '--source-account', names.admin, '--network', 'testnet', '--send=no', '--', 'get_escrow']));
  current.roles.approvers = [approver];
  sc.run(['contract', 'invoke', '--id', id, '--source-account', names.admin, '--network', 'testnet', '--', 'update_escrow', '--admin_address', who.admin, '--escrow_properties', JSON.stringify(current)]);
  return { id, deployHash: hash, who };
}

/** Funds an escrow through the service, signed by the principal identity. */
export async function fundEscrow(tw, configDir, id, principalName, amount) {
  const sc = cli(configDir);
  const f = await tw.rest.fundEscrow({ contractId: id, signer: sc.address(principalName), amount }, 'multi-release');
  const signed = sc.sign(f.unsignedXdr, principalName);
  const hash = sc.hash(signed);
  await tw.rest.sendTransaction(signed);
  return { hash, ...(await waitTx(hash)) };
}

export { plainError, scrub };
