// Policy: parse, validate, compile to a core graph, export a routing policy.
import { validateGraph, stringify, largestRemainder } from '../../../packages/core/src/index.js';
import { parseMicro } from './units.js';

export const FORMAT = 'agent-meter.policy/1';
export const KINDS = ['plan', 'code', 'verify', 'review', 'misc'];
const ID_RE = /^[a-z][a-z0-9_]{0,15}$/;

/**
 * @typedef {{label:string,inPerM:bigint,outPerM:bigint}} Model
 * @typedef {{id:string,label:string,kind:string,model:string,bps:number,priority:number,cap:bigint|null,spillTo:string|null}} Pool
 * @typedef {{format:string,name:string,budget:bigint,reserveBps:number,slackTo:string,run:{tasks:number,load:number},models:Record<string,Model>,pools:Pool[]}} Policy
 * @typedef {{path:string,message:string}} Problem
 */

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * Parse and validate a policy given as JSON text or a plain object (amounts are decimal strings).
 * Own checks first, then the core validates the compiled graph.
 * @param {string|object} input
 * @returns {{policy: Policy|null, errors: Problem[], warnings: Problem[]}}
 */
export function parsePolicy(input) {
  /** @type {Problem[]} */ const errors = [];
  /** @type {Problem[]} */ const warnings = [];
  const err = (path, message) => errors.push({ path, message });
  let o = input;
  if (typeof input === 'string') {
    try { o = JSON.parse(input); } catch (e) { return { policy: null, errors: [{ path: '', message: 'Not valid JSON: ' + e.message }], warnings }; }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { policy: null, errors: [{ path: '', message: 'The policy must be a JSON object.' }], warnings };

  const budget = parseMicro(o.budget);
  if (budget === null || budget <= 0n) err('budget', 'Budget must be a positive amount, up to 6 decimals. In JSON it is whole micro-credits as text, like "80000000" (80 credits).');
  if (!isInt(o.reserveBps, 0, 5000)) err('reserveBps', 'Reserve must be from 0% to 50% (whole basis points, 0 to 5000, in JSON).');
  const run = { tasks: o.run?.tasks ?? 120, load: o.run?.load ?? 100 };
  if (!isInt(run.tasks, 10, 400)) err('run.tasks', 'Tasks per run must be a whole number from 10 to 400.');
  if (!isInt(run.load, 10, 400)) err('run.load', 'Load must be a whole percent from 10 to 400.');

  /** @type {Record<string,Model>} */ const models = {};
  if (!o.models || typeof o.models !== 'object' || !Object.keys(o.models).length) err('models', 'Add at least one model tier.');
  for (const [id, m] of Object.entries(o.models ?? {})) {
    if (!ID_RE.test(id)) err(`models.${id}`, `Model id "${id}" must be lowercase letters, digits or _ and start with a letter.`);
    const a = parseMicro(m?.inPerM), b = parseMicro(m?.outPerM);
    if (a === null || b === null) err(`models.${id}`, `Model "${id}": prices per 1M tokens must be amounts of credits (JSON: whole micro-credits as text).`);
    else models[id] = { label: String(m.label ?? id).slice(0, 24), inPerM: a, outPerM: b };
  }

  const pools = [];
  const ids = new Set();
  if (!Array.isArray(o.pools) || !o.pools.length) err('pools', 'Add at least one pool.');
  else if (o.pools.length > 8) err('pools', 'At most 8 pools.');
  for (const [i, p] of (Array.isArray(o.pools) ? o.pools : []).entries()) {
    const at = `pools[${i}]`;
    const name = p?.label || p?.id || `pool ${i + 1}`;
    if (!ID_RE.test(p?.id ?? '')) err(at + '.id', `${name}: id must be lowercase letters, digits or _ and start with a letter.`);
    else if (ids.has(p.id)) err(at + '.id', `${name}: the id "${p.id}" is used twice.`);
    else ids.add(p.id);
    if (!(p?.model in models)) err(at + '.model', `${name}: model "${p?.model}" is not one of the model tiers.`);
    if (!isInt(p?.bps, 0, 10000)) err(at + '.bps', `${name}: share must be whole basis points from 0 to 10000.`);
    if (!isInt(p?.priority, 0, 9)) err(at + '.priority', `${name}: priority must be a whole number from 0 (first) to 9.`);
    let cap = null;
    if (p?.cap !== null && p?.cap !== undefined && p?.cap !== '') {
      cap = parseMicro(p.cap);
      if (cap === null) err(at + '.cap', `${name}: cap must be an amount of credits, or empty for no cap (JSON: micro-credits as text or null).`);
    }
    const kind = KINDS.includes(p?.kind) ? p.kind : 'misc';
    pools.push({ id: p?.id, label: String(p?.label || p?.id || '').slice(0, 24), kind, model: p?.model, bps: p?.bps, priority: p?.priority, cap, spillTo: p?.spillTo ? p.spillTo : null });
  }
  for (const [i, p] of pools.entries()) {
    const name = p.label || p.id;
    if (p.spillTo !== null && !ids.has(p.spillTo)) err(`pools[${i}].spillTo`, `${name}: spill pool "${p.spillTo}" does not exist.`);
    if (p.spillTo === p.id) err(`pools[${i}].spillTo`, `${name}: a pool cannot spill into itself.`);
    if (p.spillTo !== null && p.cap === null) warnings.push({ path: `pools[${i}].spillTo`, message: `${name}: spills only when it has a cap. Without a cap this pool never overflows.` });
    const from = models[p.model], to = models[pools.find((q) => q.id === p.spillTo)?.model ?? ''];
    if (from && to && to.inPerM + to.outPerM >= from.inPerM + from.outPerM) warnings.push({ path: `pools[${i}].spillTo`, message: `${name}: the spill pool's model is not cheaper, so a downgrade would not save credits.` });
  }
  const sumBps = pools.reduce((s, p) => s + (Number.isInteger(p.bps) ? p.bps : 0), 0);
  if (sumBps > 10000) err('pools', `Pool shares add up to ${sumBps / 100}%. They must be 100% or less.`);
  else if (sumBps < 10000 && pools.length) warnings.push({ path: 'pools', message: `Pool shares add up to ${sumBps / 100}%. The rest goes to the slack pool.` });
  const slackTo = o.slackTo ?? pools[pools.length - 1]?.id;
  if (!ids.has(slackTo)) err('slackTo', `Slack pool "${slackTo}" does not exist.`);

  if (errors.length) return { policy: null, errors, warnings };
  /** @type {Policy} */
  const policy = { format: FORMAT, name: String(o.name ?? 'Untitled').slice(0, 60), budget: /** @type {bigint} */ (budget), reserveBps: o.reserveBps, slackTo, run, models, pools };
  const v = validateGraph(buildGraph(policy, {}));
  if (!v.ok) {
    const label = (id) => pools.find((p) => `room:${p.id}` === id || `spent:${p.id}` === id)?.label ?? id;
    for (const e of v.errors) err(e.path ?? '', e.cycle ? 'Spill loop: ' + e.cycle.map(label).join(' -> ') + '. A pool must spill to a cheaper pool, never back.' : e.message.replace(/room:([a-z0-9_]+)/g, (_, i) => label('room:' + i)));
    return { policy: null, errors, warnings };
  }
  return { policy, errors, warnings };
}

/** Policy back to JSON text (amounts as strings, no BigInt in JSON.stringify). @param {Policy} p */
export function policyToText(p) {
  return stringify({ ...p, pools: p.pools.map((x) => ({ ...x, cap: x.cap === null ? null : x.cap })) }, 2);
}

/** Pool shares of the distributable budget, exact. @param {Policy} p */
export function reserveOf(p) { return (p.budget * BigInt(p.reserveBps)) / 10000n; }

/** @param {Policy} p @returns {Record<string,bigint>} */
export function sharesOf(p) {
  const base = p.budget - reserveOf(p);
  const total = (base * BigInt(p.pools.reduce((s, x) => s + x.bps, 0))) / 10000n;
  const amounts = largestRemainder(base, p.pools.map((x) => BigInt(x.bps)), 10000n, p.pools.map((x) => x.id), total);
  return Object.fromEntries(p.pools.map((x, i) => [x.id, amounts[i]]));
}

/**
 * Compile the policy and the spend so far into a core graph.
 * @param {Policy} p
 * @param {Record<string,bigint>} spent micro-credits burned so far per pool id
 * @returns {import('../../../packages/core/src/index.js').Graph|any}
 */
export function buildGraph(p, spent) {
  const share = p.pools.every((x) => Number.isInteger(x.bps)) ? sharesOf(p) : {};
  const nodes = [
    { id: 'budget', label: 'Run budget', type: 'source', amount: p.budget },
    { id: 'reserve', label: 'Reserve', type: 'sink' },
  ];
  const edges = [];
  if (p.reserveBps > 0) edges.push({ id: 'e:reserve', from: 'budget', to: 'reserve', mode: 'percent', bps: p.reserveBps, tier: 0 });
  for (const x of p.pools) {
    const s = spent[x.id] ?? 0n;
    nodes.push({ id: `spent:${x.id}`, label: `${x.label} spent`, type: 'sink' });
    const room = { id: `room:${x.id}`, label: `${x.label} headroom`, type: 'sink' };
    if (x.cap !== null) {
      room.cap = x.cap > s ? x.cap - s : 0n;
      if (x.spillTo) room.spillTo = `room:${x.spillTo}`;
    }
    nodes.push(room);
    if (s > 0n) edges.push({ id: `e:spent:${x.id}`, from: 'budget', to: `spent:${x.id}`, mode: 'fixed', amount: s, tier: 1 });
    const want = (share[x.id] ?? 0n) - s;
    if (want > 0n) edges.push({ id: `e:room:${x.id}`, from: 'budget', to: `room:${x.id}`, mode: 'fixed', amount: want, tier: 2 + x.priority });
  }
  edges.push({ id: 'e:slack', from: 'budget', to: `room:${p.slackTo}`, mode: 'remainder', tier: 99 });
  return { nodes, edges };
}

/**
 * The routing policy people deploy: model per pool, caps, spill order.
 * @param {Policy} p
 */
export function exportRouting(p) {
  const byId = new Map(p.pools.map((x) => [x.id, x]));
  const chain = (x) => { const out = []; let c = x.spillTo; while (c && out.length < 8) { out.push(c); c = byId.get(c)?.spillTo ?? null; } return out; };
  return {
    format: 'agent-meter.routing-policy/1',
    name: p.name,
    unit: 'micro-credits (1 credit = 1,000,000)',
    budget: p.budget,
    reserve: reserveOf(p),
    models: Object.fromEntries(Object.entries(p.models).map(([id, m]) => [id, { inPerMillionTokens: m.inPerM, outPerMillionTokens: m.outPerM }])),
    pools: p.pools.map((x) => ({
      pool: x.id, model: x.model, priority: x.priority, shareBps: x.bps,
      hardCap: x.cap, onCap: x.spillTo ? 'downgrade' : 'defer',
      spillOrder: chain(x).map((id) => ({ pool: id, model: byId.get(id).model })),
    })),
    slackPool: p.slackTo,
  };
}

/** Text of the routing policy. @param {Policy} p */
export function routingText(p) { return stringify(exportRouting(p), 2); }
