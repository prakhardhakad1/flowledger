// CSV of the run. Text cells that start with = + - @ get a leading apostrophe so spreadsheets do not run them.

/** @param {unknown} v */
export function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const CSV_HEAD = ['tick', 'task', 'pool', 'decision', 'ran_on_pool', 'model', 'tokens_in', 'tokens_out', 'cost_micro', 'wanted_cost_micro', 'governed_spent_micro', 'ungoverned_demand_micro', 'budget_micro', 'sum_pools_plus_unallocated_micro', 'proof_ok'];

/**
 * One row per tick. All money columns are integer micro-credits.
 * @param {import('./policy.js').Policy} policy
 * @param {ReturnType<import('./sim.js').runGoverned>} frames
 * @param {ReturnType<import('./sim.js').runUngoverned>} ungov
 */
export function runCsv(policy, frames, ungov) {
  const rows = [CSV_HEAD.join(',')];
  for (const f of frames) {
    if (!f.task) continue;
    const d = f.decision;
    rows.push([
      f.tick, f.task.label, d.pool, d.kind, d.ranOn ?? '', d.model ?? '',
      f.task.inTokens, f.task.outTokens, d.cost, d.wanted ?? d.cost,
      f.spentTotal, ungov[f.tick].demand, policy.budget, f.proof.pools + f.proof.unallocated, f.proof.ok,
    ].map(csvCell).join(','));
  }
  return rows.join('\r\n') + '\r\n';
}
