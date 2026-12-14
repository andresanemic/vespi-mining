// Local Groth16 setup for the validity circuit: one powers-of-tau contribution, one phase-2
// contribution. Single-party and local: fine for a testnet demo, not for production.
// Entropy comes from the OS and is never written down; the intermediate files stay in build/.
// Writes keys/verification_key.json and keys/vk.sha256, and copies the wasm and the final zkey
// to app/public/zk/, where the browser loads them.
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as snarkjs from 'snarkjs';
import { BUILD, ROOT, paths, sha256Hex, terminateCurves } from './lib.mjs';

const log = { info: (m) => console.log(m), warn: (m) => console.warn(m), error: (m) => console.error(m), debug() {} };
const quiet = { info() {}, warn: (m) => console.warn(m), error: (m) => console.error(m), debug() {} };

const info = await snarkjs.r1cs.info(paths.strict.r1cs);
const needed = info.nConstraints + info.nPubInputs + info.nOutputs + 1;
const power = Math.max(13, Math.ceil(Math.log2(needed)));
console.log(`constraints ${info.nConstraints}, public inputs ${info.nPubInputs}: powers of tau 2^${power}`);

const ceremony = path.join(BUILD, 'ceremony');
mkdirSync(ceremony, { recursive: true });
const f = (n) => path.join(ceremony, n);
const entropy = () => randomBytes(64).toString('hex');

const curve = await snarkjs.curves.getCurveFromName('bn128');
await snarkjs.powersOfTau.newAccumulator(curve, power, f('pot_0000.ptau'), quiet);
await snarkjs.powersOfTau.contribute(f('pot_0000.ptau'), f('pot_0001.ptau'), 'vespi-mining phase 1', entropy(), quiet);
await snarkjs.powersOfTau.preparePhase2(f('pot_0001.ptau'), f('pot_final.ptau'), quiet);
await snarkjs.zKey.newZKey(paths.strict.r1cs, f('pot_final.ptau'), f('vigencia_0000.zkey'), quiet);
await snarkjs.zKey.contribute(f('vigencia_0000.zkey'), f('vigencia_final.zkey'), 'vespi-mining phase 2', entropy(), quiet);
const ok = await snarkjs.zKey.verifyFromR1cs(paths.strict.r1cs, f('pot_final.ptau'), f('vigencia_final.zkey'), quiet);
if (!ok) throw new Error('zkey does not verify against the r1cs and the ptau');

const vk = await snarkjs.zKey.exportVerificationKey(f('vigencia_final.zkey'));
mkdirSync(path.dirname(paths.keys.vk), { recursive: true });
writeFileSync(paths.keys.vk, JSON.stringify(vk, null, 2) + '\n');
const digest = sha256Hex(readFileSync(paths.keys.vk));
writeFileSync(paths.keys.vkSha, `${digest}  verification_key.json\n`);

mkdirSync(paths.served.dir, { recursive: true });
copyFileSync(paths.strict.wasm, paths.served.wasm);
copyFileSync(f('vigencia_final.zkey'), paths.served.zkey);

log.info(`zkey verified against r1cs and ptau: ${ok}`);
log.info(`verification key sha256 ${digest}`);
log.info(`served: ${path.relative(ROOT, paths.served.wasm)} (${readFileSync(paths.served.wasm).length} bytes), ${path.relative(ROOT, paths.served.zkey)} (${readFileSync(paths.served.zkey).length} bytes)`);
await terminateCurves();
