// State shared by every Agent Meter page: one policy, one seed, one unit setting, all under fl2:am:.
import { parsePolicy, sharesOf, reserveOf } from './policy.js';
import { presetPolicy } from './presets.js';
import { genTasks, runGoverned, runUngoverned, summarize } from './sim.js';
import { fmtCredits, fmtMicro } from './units.js';
import { loadRuns, saveRuns, sampleRuns, makeRecord } from './runs.js';
import { applyImport, deserializeTasks } from './logimport.js';

export const store = (() => { try { return window.localStorage; } catch { return undefined; } })();
const KEY = 'fl2:am:state', OLD = 'agent-meter.v1';

// imp: an imported usage log {name, budget (micro text), tasks (serialized)}. null = the seeded demo.
export const S = { obj: presetPolicy('solo'), seed: 'kiroween', units: 'credits', imp: null };
try {
  const s = JSON.parse(store?.getItem(KEY) ?? store?.getItem(OLD) ?? 'null');
  if (s?.obj && typeof s.obj === 'object') S.obj = s.obj;
  if (s?.seed) S.seed = String(s.seed);
  if (s?.units === 'micro') S.units = 'micro';
  if (s?.imp && Array.isArray(s.imp.tasks) && /^\d+$/.test(String(s.imp.budget))) S.imp = s.imp;
} catch { /* corrupt storage: keep defaults */ }
const q = new URLSearchParams(location.search);
if (q.get('preset')) { try { S.obj = presetPolicy(q.get('preset')); } catch { /* ignore */ } }
if (q.get('seed')) S.seed = q.get('seed');
export const save = () => { try { store?.setItem(KEY, JSON.stringify({ obj: S.obj, seed: S.seed, units: S.units, imp: S.imp })); return true; } catch { return false; } };

export const fmt = (v) => (S.units === 'micro' ? fmtMicro(v) : fmtCredits(v, 2));
export const unitName = () => (S.units === 'micro' ? 'micro-credits' : 'credits');

/** The policy being run: the saved one, with the budget and caps swapped in when a log is imported. */
export const activeObj = () => (S.imp ? applyImport(S.obj, S.imp) : S.obj);

/** Parse the current policy and run it, both ways. */
export function model() {
  const r = parsePolicy(activeObj());
  if (!r.policy) return { ok: false, errors: r.errors, warnings: r.warnings };
  const P = r.policy, tasks = S.imp ? deserializeTasks(S.imp.tasks, P) : genTasks(P, S.seed), frames = runGoverned(P, tasks), ungov = runUngoverned(P, tasks);
  return { ok: true, errors: [], warnings: r.warnings, P, tasks, frames, ungov, N: tasks.length, shares: sharesOf(P), reserve: reserveOf(P), sum: (t) => summarize(P, frames, ungov, t) };
}

export const poolColor = (i) => `var(--p${i % 8})`;

// ---- run history ----
export function getRuns() {
  let runs = loadRuns(store);
  if (!runs) { runs = sampleRuns(Date.now()); saveRuns(store, runs); }
  return runs;
}
/** Save the current policy and seed as a run (newest first). Returns the new record. */
export function addRun(name) {
  const rec = makeRecord(activeObj(), S.seed, Date.now(), name ?? (S.imp ? 'Log: ' + S.imp.name : undefined), S.imp?.tasks);
  const same = (r) => r.seed === rec.seed && JSON.stringify(r.policy) === JSON.stringify(rec.policy) && JSON.stringify(r.tasks) === JSON.stringify(rec.tasks);
  saveRuns(store, [rec, ...getRuns().filter((r) => !same(r))]);
  return rec;
}
export const setRuns = (runs) => saveRuns(store, runs);

export function download(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const slug = (t) => String(t ?? 'policy').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'policy';
