// The receipt of one signed step (request, certify or validate), built with the Vespi kernel, unmodified.
// Its digest is the hash the step's wallet anchors on receipt_anchor.
//
// A step receipt carries four fields and nothing about the person: the step, the certification's internal
// id, the signer (the wallet that signs) and the date of the step in the mock's clock. The kernel keeps a
// closed set of receipt fields, so they travel in fields it keeps: operation.id (certificationId),
// action (step), decidedBy (signer) and at. Everything else in the receipt is the kernel's fixed shape.
import kernelReceipt from '../kernel/receipt.js';

export type Step = 'request' | 'certify' | 'validate';
export type StepInput = { step: Step; certificationId: string; signer: string; at: string };

/** What the kernel's buildReceipt returns, as far as this module reads it. */
export type StepReceipt = {
  operation: { id: string; goal: string };
  action?: string;
  decidedBy?: string;
  at: string;
  digest: string;
  [field: string]: unknown;
};

// The kernel is JavaScript with no types: TypeScript would infer every parameter as required and would not
// see `digest`, which buildReceipt adds after building the object. This is the typed surface we use.
type KernelBuild = (input: {
  operation: { id: string; goal: string; action?: string };
  capabilityId: string;
  outcome: { status: 'not_verified' };
  decidedBy: string;
  at: string;
}) => StepReceipt;
const { buildReceipt } = kernelReceipt as unknown as { buildReceipt: KernelBuild };

const STEPS: readonly Step[] = ['request', 'certify', 'validate'];
export const STEP_CAPABILITY = 'vespi-mining.step';
const GOAL = 'certification step';

export function buildStepReceipt(input: StepInput): { receipt: StepReceipt; hash: string } {
  if (!STEPS.includes(input.step)) throw new Error(`unknown step: ${String(input.step)}`);
  for (const k of ['certificationId', 'signer', 'at'] as const) {
    if (typeof input[k] !== 'string' || input[k] === '') throw new Error(`step receipt needs ${k}`);
  }
  const receipt = buildReceipt({
    operation: { id: input.certificationId, goal: GOAL, action: input.step },
    capabilityId: STEP_CAPABILITY,
    // No verifier runs on a step: the receipt says so, and its anchor is the external evidence.
    outcome: { status: 'not_verified' },
    decidedBy: input.signer,
    at: input.at,
  });
  // The kernel drops a value it will not keep (over 512 characters) instead of failing; a hash that
  // left a field out would anchor something other than what was signed, so it is refused here.
  const kept = { step: receipt.action, certificationId: receipt.operation?.id, signer: receipt.decidedBy, at: receipt.at };
  for (const k of ['step', 'certificationId', 'signer', 'at'] as const) {
    if (kept[k] !== input[k]) throw new Error(`step receipt cannot keep ${k}: the value is longer than the receipt allows`);
  }
  return { receipt, hash: receipt.digest };
}

/** The four fields of a step receipt, read back; null if the receipt is not a step receipt. */
export function stepFields(receipt: StepReceipt): StepInput | null {
  const step = receipt.action as Step | undefined;
  if (!step || !STEPS.includes(step) || receipt.operation?.goal !== GOAL || typeof receipt.decidedBy !== 'string') return null;
  return { step, certificationId: receipt.operation.id, signer: receipt.decidedBy, at: receipt.at };
}
