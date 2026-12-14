// The seeded history: the certifications the demo starts with were signed by ordinary demo accounts, one
// per role, and anchored once by scripts/chain/seed-history.mjs before the demo is published. The app does
// not carry a list of hashes: it recomputes each one from the mock's data with this function, the same one
// the seeding script imports, and reads anchored(signer, hash) on the network.
import type { Role } from './visit';
import type { Step } from './receipts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';

export const ROLE_OF_STEP: Record<Step, Role> = { request: 'operador', certify: 'instructor', validate: 'jefatura' };

/** The demo accounts that signed the seeded history (deployment.json, seedSigners, once seeded). */
export type SeedSigners = Record<Role, string>;

/** The signer and receipt hash of one seeded step: the step receipt signed by its role's demo account. */
export function seededStepHash(input: { certificationId: string; step: Step; at: string }, signers: SeedSigners): { signer: string; hash: string } {
  const signer = signers[ROLE_OF_STEP[input.step]];
  if (!signer) throw new Error(`no seed signer for ${input.step}`);
  return { signer, hash: buildStepReceipt({ ...input, signer }).hash };
}
