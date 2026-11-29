// Bring your own run: parse a usage log (CSV or JSON array), map agents to pools, build the task list the governor replays.
// Pure functions, no DOM. Bad rows are reported with their line number and skipped. Nothing here throws on bad input.
import { parseCredits, taskCost } from './units.js';

export const MAX_ROWS = 400;
export const MAX_BYTES = 2_000_000;

const ALIAS = {
  timestamp: ['timestamp', 'time', 'ts', 'date', 'datetime', 'created_at'],
  agent: ['agent', 'agent_name', 'role', 'name'],
  model: ['model', 'model_id'],
  inTokens: ['input_tokens', 'in_tokens', 'prompt_tokens', 'tokens_in', 'input'],
  outTokens: ['output_tokens', 'out_tokens', 'completion_tokens', 'tokens_out', 'output'],
  credits: ['credits', 'credit', 'cost', 'credits_used'],
};
const canon = (k) => { const n = String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'); return Object.keys(ALIAS).find((c) => ALIAS[c].includes(n)) ?? null; };

/** Split one CSV line. Quotes and "" escapes work; a quoted field cannot span lines (shortcut: single-line records only). @param {string} line */
export function splitCsv(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true;
    else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const wholeNum = (v) => {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? BigInt(v) : null;
  if (typeof v === 'string' && /^\d{1,12}$/.test(v.trim())) return BigInt(v.trim());
  return null;
};

/** Check one record (already keyed by canonical names). @returns {{row?:object, error?:string}} */
function checkRecord(rec, line) {
  const agent = String(rec.agent ?? '').trim();
  if (!agent) return { error: 'agent is empty' };
  const inT = wholeNum(rec.inTokens), outT = wholeNum(rec.outTokens);
  if (inT === null) return { error: `input_tokens must be a whole number, got "${String(rec.inTokens ?? '').slice(0, 20)}"` };
  if (outT === null) return { error: `output_tokens must be a whole number, got "${String(rec.outTokens ?? '').slice(0, 20)}"` };
  let credits = null;
  if (rec.credits !== undefined && rec.credits !== null && String(rec.credits).trim() !== '') {
    credits = parseCredits(typeof rec.credits === 'number' ? String(rec.credits) : rec.credits);
    if (credits === null) return { error: `credits must be an amount like 0.0125, got "${String(rec.credits).slice(0, 20)}"` };
  }
  return { row: { line, ts: String(rec.timestamp ?? '').slice(0, 40), agent: agent.slice(0, 60), model: String(rec.model ?? '').slice(0, 40), inTokens: inT, outTokens: outT, credits } };
}

/**
 * Parse a usage log. CSV needs a header row; JSON is an array of objects. For JSON, "line" is the item number.
 * @param {unknown} text
 * @returns {{format:'csv'|'json'|'none', rows:{line:number,ts:string,agent:string,model:string,inTokens:bigint,outTokens:bigint,credits:bigint|null}[], errors:{line:number,message:string}[], dropped:number}}
 */
export function parseLog(text) {
  const res = { format: /** @type {'csv'|'json'|'none'} */ ('none'), rows: [], errors: [], dropped: 0 };
  try {
    if (typeof text !== 'string' || !text.trim()) { res.errors.push({ line: 1, message: 'The log is empty. Paste rows or drop a file.' }); return res; }
    if (text.length > MAX_BYTES) { res.errors.push({ line: 1, message: 'The log is over 2 MB. Cut it down to one session.' }); return res; }
    const src = text.replace(/^\uFEFF/, '');
    const add = (rec, line) => {
      const r = checkRecord(rec, line);
      if (r.error) res.errors.push({ line, message: r.error });
      else if (res.rows.length >= MAX_ROWS) res.dropped++;
      else res.rows.push(r.row);
    };
    if (src.trimStart().startsWith('[')) {
      res.format = 'json';
      let arr;
      try { arr = JSON.parse(src); } catch (e) { res.errors.push({ line: 1, message: 'Not valid JSON: ' + e.message }); return res; }
      if (!Array.isArray(arr)) { res.errors.push({ line: 1, message: 'JSON must be an array of records.' }); return res; }
      arr.forEach((o, i) => {
        if (!o || typeof o !== 'object' || Array.isArray(o)) return res.errors.push({ line: i + 1, message: 'Item is not an object' });
        const rec = {};
        for (const [k, v] of Object.entries(o)) { const c = canon(k); if (c && !(c in rec)) rec[c] = v; }
        add(rec, i + 1);
      });
    } else {
      res.format = 'csv';
      const lines = src.split(/\r?\n/);
      let hi = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#'));
      if (hi < 0) { res.errors.push({ line: 1, message: 'No header row found.' }); return res; }
      const cols = splitCsv(lines[hi]).map(canon);
      const miss = ['agent', 'inTokens', 'outTokens'].filter((c) => !cols.includes(c));
      if (miss.length) {
        const nm = { agent: 'agent', inTokens: 'input_tokens', outTokens: 'output_tokens' };
        res.errors.push({ line: hi + 1, message: `Header is missing: ${miss.map((m) => nm[m]).join(', ')}. Expected timestamp,agent,model,input_tokens,output_tokens,credits.` });
        return res;
      }
      for (let i = hi + 1; i < lines.length; i++) {
        const l = lines[i];
        if (!l.trim() || l.trim().startsWith('#')) continue;
        const cells = splitCsv(l);
        if (cells.length !== cols.length) { res.errors.push({ line: i + 1, message: `Expected ${cols.length} columns, found ${cells.length}` }); continue; }
        const rec = {};
        cols.forEach((c, j) => { if (c && !(c in rec)) rec[c] = cells[j]; });
        add(rec, i + 1);
      }
    }
    if (!res.rows.length && !res.errors.length) res.errors.push({ line: 1, message: 'No data rows found.' });
  } catch (e) { res.errors.push({ line: 1, message: 'Could not read the log: ' + (e?.message ?? e) }); }
  return res;
}

const KIND_WORDS = [
  ['review', /review|audit|critic|judge|security|approv/],
  ['verify', /test|verif|qa|lint|check|\bci\b|validat/],
  ['plan', /plan|orchestr|conduct|architect|lead|manager|supervis|rout/],
  ['misc', /doc|summar|triage|changelog|commit|label|tag|autocomplet|misc/],
  ['code', /cod|dev|implement|build|engineer|refactor|front|back|worker|chat|agent|fix|edit/],
];
const flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Map each distinct agent to a pool of the policy. Exact id or label first, then name keywords per pool kind, else the slack pool.
 * @param {string[]} agents @param {import('./policy.js').Policy} policy
 * @returns {Map<string,{poolId:string,how:'name'|'keyword'|'fallback'}>}
 */
export function mapAgents(agents, policy) {
  const out = new Map();
  for (const a of new Set(agents)) {
    const f = flat(a);
    const exact = policy.pools.find((p) => flat(p.id) === f || flat(p.label) === f);
    if (exact) { out.set(a, { poolId: exact.id, how: 'name' }); continue; }
    const kind = KIND_WORDS.find(([, re]) => re.test(String(a).toLowerCase()))?.[0];
    const pool = kind && policy.pools.find((p) => p.kind === kind);
    out.set(a, pool ? { poolId: pool.id, how: 'keyword' } : { poolId: policy.slackTo, how: 'fallback' });
  }
  return out;
}

/** Task list for the simulator, in log order. @param {ReturnType<typeof parseLog>['rows']} rows @param {import('./policy.js').Policy} policy */
export function buildTasks(rows, policy) {
  const map = mapAgents(rows.map((r) => r.agent), policy);
  const kind = new Map(policy.pools.map((p) => [p.id, p.kind]));
  return rows.map((r, i) => {
    const poolId = map.get(r.agent).poolId;
    return { n: i + 1, poolId, kind: kind.get(poolId), label: r.agent, inTokens: r.inTokens, outTokens: r.outTokens };
  });
}

/** What the log would cost on the policy's own models, no governor. @param {ReturnType<typeof buildTasks>} tasks @param {import('./policy.js').Policy} policy */
export function pricedDemand(tasks, policy) {
  const pm = new Map(policy.pools.map((p) => [p.id, policy.models[p.model]]));
  return tasks.reduce((s, t) => s + taskCost(t, pm.get(t.poolId)), 0n);
}

/** Default replay budget: 75% of the priced demand, in whole 0.01 credits, at least 0.01. @param {bigint} demand */
export function suggestBudget(demand) {
  const b = ((demand * 75n) / 100n / 10000n) * 10000n;
  return b > 0n ? b : 10000n;
}

/** Plain policy object for the replay: the budget replaced, caps scaled by the same ratio, run size matched. @param {any} obj @param {{budget:string,tasks:any[]}} imp */
export function applyImport(obj, imp) {
  const o = JSON.parse(JSON.stringify(obj));
  let old = null;
  try { old = BigInt(o.budget); } catch { /* keep caps as they are */ }
  const nb = BigInt(imp.budget);
  o.budget = String(nb);
  if (old && old > 0n) for (const p of o.pools ?? []) if (p.cap !== null && p.cap !== undefined && p.cap !== '') { try { p.cap = String((BigInt(p.cap) * nb) / old); } catch { /* leave */ } }
  o.run = { ...(o.run ?? {}), tasks: Math.max(10, Math.min(400, imp.tasks.length)) };
  return o;
}

/** Tasks to text for storage (no BigInt in JSON). */
export const serializeTasks = (tasks) => tasks.map((t) => ({ n: t.n, poolId: t.poolId, kind: t.kind, label: t.label, i: String(t.inTokens), o: String(t.outTokens) }));

/** Back from storage. Bad entries are dropped, unknown pools go to the slack pool. @param {any} arr @param {import('./policy.js').Policy} policy */
export function deserializeTasks(arr, policy) {
  if (!Array.isArray(arr)) return [];
  const ids = new Set(policy.pools.map((p) => p.id));
  const kind = new Map(policy.pools.map((p) => [p.id, p.kind]));
  const out = [];
  for (const t of arr.slice(0, MAX_ROWS)) {
    const i = wholeNum(t?.i), o = wholeNum(t?.o);
    if (i === null || o === null) continue;
    const poolId = ids.has(t.poolId) ? t.poolId : policy.slackTo;
    out.push({ n: out.length + 1, poolId, kind: kind.get(poolId), label: String(t.label ?? '').slice(0, 60), inTokens: i, outTokens: o });
  }
  return out;
}

/**
 * The before/after sentence for a replayed run.
 * @param {{frames:any[], sum:any, N:number, fmt:(v:bigint)=>string, poolLabel:(id:string)=>string}} a
 */
export function verdict({ frames, sum, N, fmt, poolLabel }) {
  const cap = frames.slice(1).flatMap((f) => f.events).find((e) => e.level === 'cap');
  const after = `With the governor it finished ${sum.completed} of ${N} tasks${sum.deferred ? ` (${sum.deferred} deferred)` : ''} and saved ${fmt(sum.saved < 0n ? 0n : sum.saved)} credits.`;
  const before = sum.ungovStoppedAt
    ? `This real run would have hit the budget at task ${sum.ungovStoppedAt} of ${N}.`
    : 'This real run fits the budget even without the governor.';
  return { before, after, capNote: cap ? `${poolLabel(cap.pool)} reached its cap at task ${cap.tick}.` : '' };
}
