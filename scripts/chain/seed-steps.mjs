// The send loop of seed-history.mjs, apart so it can be tested without a network: for each step it
// reads anchored(signer, hash) first and skips a pair already on the chain, sends the anchor otherwise,
// reads anchored again, and stops at the first pair that did not land.
/**
 * @param {Array<{ role: string, signer: string, receiptHash: string }>} rows
 * @param {{ isAnchored(row): Promise<boolean>, send(row): Promise<{ ok: boolean, hash?: string | null, status?: string, error?: string }> }} port
 * @returns {Promise<{ ok: boolean, rows: object[], failed?: object }>}
 */
export async function anchorSteps(rows, port) {
  const done = [];
  for (const row of rows) {
    if (await port.isAnchored(row)) {
      done.push({ ...row, status: 'already anchored' });
      continue;
    }
    const r = await port.send(row);
    const landed = await port.isAnchored(row);
    const out = { ...row, tx: r.hash ?? null, status: landed ? (r.status ?? 'SUCCESS') : (r.error ?? r.status ?? 'not anchored') };
    done.push(out);
    if (!landed) return { ok: false, rows: done, failed: out };
  }
  return { ok: true, rows: done };
}
