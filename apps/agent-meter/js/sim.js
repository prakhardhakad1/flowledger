// Seeded task stream, governed run (calls core allocate every tick) and ungoverned replay.
import { allocate } from '../../../packages/core/src/index.js';
import { buildGraph, sharesOf } from './policy.js';
import { taskCost } from './units.js';

/** FNV-1a hash of the seed text, then mulberry32. Same seed, same numbers. @param {string|number} seed */
export function prng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROFILE = {
  plan: { inT: [6000, 30000], outT: [800, 4000], names: ['Plan sprint', 'Split epic into tasks', 'Choose next step', 'Re-plan after failure', 'Assign work'] },
  code: { inT: [40000, 260000], outT: [4000, 30000], names: ['Refactor module', 'Implement endpoint', 'Fix flaky bug', 'Write migration', 'Add feature flag', 'Port component', 'Optimise query'] },
  verify: { inT: [20000, 120000], outT: [1000, 8000], names: ['Run test suite', 'Check types', 'Lint and build', 'Replay failing case'] },
  review: { inT: [15000, 90000], outT: [2000, 10000], names: ['Review diff', 'Security pass', 'Check style guide', 'Summarise PR'] },
  misc: { inT: [3000, 20000], outT: [500, 3000], names: ['Update docs', 'Draft changelog', 'Tag issues', 'Summarise logs'] },
};

/**
 * Deterministic task list. Pools are picked by share, with bursts: coding in the middle, checks near the end.
 * @param {import('./policy.js').Policy} policy
 * @param {string|number} seed
 */
export function genTasks(policy, seed) {
  const r = prng(seed);
  const N = policy.run.tasks;
  const load = BigInt(policy.run.load);
  const ri = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const tasks = [];
  for (let n = 1; n <= N; n++) {
    const ph = n / N;
    const w = policy.pools.map((p) => {
      let b = 1;
      if (p.kind === 'code' && ph > 0.25 && ph < 0.65) b = 2.4;
      if ((p.kind === 'verify' || p.kind === 'review') && ph >= 0.65) b = 1.8;
      if (p.kind === 'plan' && ph < 0.15) b = 2;
      return p.bps * b;
    });
    const sum = w.reduce((a, b) => a + b, 0) || 1;
    let x = r() * sum, k = 0;
    while (k < w.length - 1 && x >= w[k]) { x -= w[k]; k++; }
    const p = policy.pools[k];
    const pr = PROFILE[p.kind] ?? PROFILE.misc;
    tasks.push({
      n, poolId: p.id, kind: p.kind,
      label: pr.names[ri(0, pr.names.length - 1)],
      inTokens: (BigInt(ri(...pr.inT)) * load) / 100n,
      outTokens: (BigInt(ri(...pr.outT)) * load) / 100n,
    });
  }
  return tasks;
}

/** @typedef {{n:number,poolId:string,kind:string,label:string,inTokens:bigint,outTokens:bigint}} Task */

const sumBig = (xs) => xs.reduce((a, b) => a + b, 0n);

/**
 * Proof: every sink plus unallocated equals the budget, in BigInt.
 * @param {any} result @param {bigint} budget
 */
export function proof(result, budget) {
  const pools = sumBig(Object.values(result.sinks));
  return { pools, unallocated: result.unallocated, budget, ok: pools + result.unallocated === budget && result.total === budget };
}

/**
 * Governed run. Each tick calls core allocate with the spend so far.
 * @param {import('./policy.js').Policy} policy
 * @param {Task[]} tasks
 */
export function runGoverned(policy, tasks) {
  const pools = new Map(policy.pools.map((p) => [p.id, p]));
  const share = sharesOf(policy);
  const spent = Object.fromEntries(policy.pools.map((p) => [p.id, 0n]));
  const alloc = () => allocate(buildGraph(policy, spent));
  let result = alloc();
  const capHit = new Set(), warned = new Set();
  const frames = [{ tick: 0, task: null, decision: null, spent: { ...spent }, spentTotal: 0n, result, proof: proof(result, policy.budget), events: [] }];
  let spentTotal = 0n;
  const label = (id) => pools.get(id).label;
  const mdl = (id) => policy.models[pools.get(id).model];

  for (const task of tasks) {
    const events = [];
    const room = (id) => result.sinks[`room:${id}`] ?? 0n;
    // chain: own pool, then its spill pools, then the slack pool as the last resort
    const chain = [task.poolId];
    for (let c = pools.get(task.poolId).spillTo; c && !chain.includes(c); c = pools.get(c).spillTo) chain.push(c);
    if (!chain.includes(policy.slackTo)) chain.push(policy.slackTo);
    const own = pools.get(task.poolId);
    const ownCost = taskCost(task, mdl(task.poolId));
    let ranOn = null, cost = ownCost;
    for (const id of chain) {
      const c = taskCost(task, mdl(id));
      if (c <= room(id)) { ranOn = id; cost = c; break; }
    }
    let decision;
    if (ranOn === null) {
      decision = { kind: 'defer', pool: task.poolId, ranOn: null, model: null, cost: 0n, wanted: ownCost };
      events.push({ tick: task.n, level: 'err', pool: task.poolId, text: `Task ${task.n} (${own.label}) deferred: no pool has headroom for ${task.label}` });
    } else if (ranOn === task.poolId) {
      decision = { kind: 'run', pool: task.poolId, ranOn, model: own.model, cost };
      events.push({ tick: task.n, level: 'info', pool: ranOn, text: `Task ${task.n} ${label(ranOn)}: ${task.label} on ${policy.models[own.model].label}` });
    } else {
      const to = pools.get(ranOn);
      decision = { kind: 'downgrade', pool: task.poolId, ranOn, model: to.model, cost, wanted: ownCost };
      const capLeft = own.cap === null ? null : own.cap > spent[own.id] ? own.cap - spent[own.id] : 0n;
      const why = capLeft !== null && capLeft < ownCost ? 'hit cap' : 'used its share';
      const tail = `downgraded to ${policy.models[to.model].label} (${to.label} pool)`;
      if (!capHit.has(task.poolId)) {
        capHit.add(task.poolId);
        events.push({ tick: task.n, level: 'cap', pool: task.poolId, text: `${own.label} ${why} at task ${task.n} -> ${tail}` });
      } else {
        events.push({ tick: task.n, level: 'down', pool: task.poolId, text: `Task ${task.n} (${own.label}) ${tail}` });
      }
    }
    if (ranOn !== null) { spent[ranOn] += cost; spentTotal += cost; }
    result = alloc();
    for (const p of policy.pools) {
      const lim = p.cap ?? share[p.id];
      if (lim > 0n && !warned.has(p.id) && spent[p.id] * 5n >= lim * 4n) {
        warned.add(p.id);
        events.push({ tick: task.n, level: 'warn', pool: p.id, text: `${p.label} at 80% of its ${p.cap === null ? 'share' : 'cap'}` });
      }
    }
    if (task.n === tasks.length) events.push({ tick: task.n, level: 'done', pool: null, text: `Run complete. The reserve was never touched.` });
    frames.push({ tick: task.n, task, decision, spent: { ...spent }, spentTotal, result, proof: proof(result, policy.budget), events });
  }
  return frames;
}

/**
 * Same tasks, no governor: own pool, own model, no caps, no reserve. Stops at the first task that does not fit the budget.
 * @param {import('./policy.js').Policy} policy
 * @param {Task[]} tasks
 */
export function runUngoverned(policy, tasks) {
  const mdl = new Map(policy.pools.map((p) => [p.id, policy.models[p.model]]));
  let demand = 0n, burned = 0n, completed = 0, stoppedAt = 0;
  const rows = [{ tick: 0, demand: 0n, burned: 0n, completed: 0, stoppedAt: 0 }];
  for (const t of tasks) {
    const c = taskCost(t, mdl.get(t.poolId));
    demand += c;
    if (!stoppedAt) {
      if (burned + c <= policy.budget) { burned += c; completed++; } else stoppedAt = t.n;
    }
    rows.push({ tick: t.n, demand, burned, completed, stoppedAt });
  }
  return rows;
}

/**
 * Before/after numbers at a tick.
 * @param {import('./policy.js').Policy} policy
 * @param {ReturnType<typeof runGoverned>} frames
 * @param {ReturnType<typeof runUngoverned>} ungov
 * @param {number} tick
 */
export function summarize(policy, frames, ungov, tick) {
  let completed = 0, downgraded = 0, deferred = 0;
  for (let i = 1; i <= tick; i++) {
    const k = frames[i].decision.kind;
    if (k === 'run') completed++; else if (k === 'downgrade') { completed++; downgraded++; } else deferred++;
  }
  const f = frames[tick], u = ungov[tick];
  const over = u.demand > policy.budget ? u.demand - policy.budget : 0n;
  return {
    tick, governedSpent: f.spentTotal, ungovDemand: u.demand, ungovBurned: u.burned,
    saved: u.demand - f.spentTotal, overspend: over,
    completed, downgraded, deferred, ungovCompleted: u.completed, ungovStoppedAt: u.stoppedAt,
    pctDowngradedNum: completed ? Math.round((downgraded * 1000) / completed) / 10 : 0,
  };
}
