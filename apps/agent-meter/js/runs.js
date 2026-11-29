// Run history. A saved run is the policy plus the seed, so any run can be replayed exactly (the simulator is deterministic).
// Only text goes to localStorage: amounts in a policy are digit strings, never BigInt.
import { parsePolicy, reserveOf } from './policy.js';
import { genTasks, runGoverned, runUngoverned, summarize } from './sim.js';
import { PRESETS } from './presets.js';
import { deserializeTasks } from './logimport.js';

export const MAX_RUNS = 12;
const KEY = 'fl2:am:runs';

/** @param {object} policy plain policy object @param {string} seed @param {number} ts @param {string} [name] */
export function makeRecord(policy, seed, ts, name) {
  return { id: `r${ts.toString(36)}${String(seed).replace(/[^a-z0-9]/gi, '').slice(0, 6)}`, ts, name: String(name ?? policy?.name ?? 'Untitled').slice(0, 60), seed: String(seed), policy: JSON.parse(JSON.stringify(policy)) };
}

/** Replay a record. Returns null when its policy no longer validates. @param {{policy:object,seed:string}} rec */
export function evaluate(rec) {
  const r = parsePolicy(rec.policy);
  if (!r.policy) return null;
  const P = r.policy, tasks = rec.tasks ? deserializeTasks(rec.tasks, P) : genTasks(P, rec.seed);
  if (!tasks.length) return null;
  const frames = runGoverned(P, tasks), ungov = runUngoverned(P, tasks);
  const N = tasks.length, sum = summarize(P, frames, ungov, N);
  return { policy: P, tasks, frames, ungov, N, sum, spentByPool: frames[N].spent, reserve: reserveOf(P), proofOk: frames.every((f) => f.proof.ok) };
}

/**
 * Side-by-side numbers for two evaluated runs. Each row: label, a, b, delta (b - a) and which direction is better.
 * @param {NonNullable<ReturnType<typeof evaluate>>} A @param {NonNullable<ReturnType<typeof evaluate>>} B
 */
export function compareRuns(A, B) {
  const row = (key, label, a, b, better, kind = 'credits') => ({ key, label, a, b, delta: b - a, better, kind });
  return [
    row('budget', 'Budget', A.policy.budget, B.policy.budget, 'none'),
    row('spent', 'Spent (governed)', A.sum.governedSpent, B.sum.governedSpent, 'lower'),
    row('demand', 'Demand without governor', A.sum.ungovDemand, B.sum.ungovDemand, 'none'),
    row('saved', 'Credits saved', A.sum.saved, B.sum.saved, 'higher'),
    row('overspend', 'Overspend avoided', A.sum.overspend, B.sum.overspend, 'higher'),
    row('completed', 'Tasks completed', BigInt(A.sum.completed), BigInt(B.sum.completed), 'higher', 'count'),
    row('downgraded', 'Tasks downgraded', BigInt(A.sum.downgraded), BigInt(B.sum.downgraded), 'lower', 'count'),
    row('deferred', 'Tasks deferred', BigInt(A.sum.deferred), BigInt(B.sum.deferred), 'lower', 'count'),
  ];
}

/** Three sample runs from the presets, so History is never empty. */
export function sampleRuns(now = 1700000000000) {
  return PRESETS.map((p, i) => makeRecord(p.policy, ['kiroween', 'sprint', 'crunch'][i], now - (3 - i) * 3600000, p.title));
}

/** @param {Storage|undefined} store */
export function loadRuns(store) {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? 'null');
    if (Array.isArray(v)) return v.filter((r) => r && typeof r.id === 'string' && r.policy && typeof r.seed === 'string').slice(0, MAX_RUNS);
  } catch { /* corrupt: start over */ }
  return null;
}
/** Newest first, capped at MAX_RUNS. @param {Storage|undefined} store @param {any[]} runs */
export function saveRuns(store, runs) { try { store?.setItem(KEY, JSON.stringify(runs.slice(0, MAX_RUNS))); return true; } catch { return false; } }
