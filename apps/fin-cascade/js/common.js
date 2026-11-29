// State shared by every Fin Cascade page. One plan, one payout, one simulator setup, all in localStorage under fl2:fin:.
import { config, fmt, parseRupees } from './money.js';
import { loadState, saveState, clearState } from './storage.js';
import { DEFAULT_PRESET, PRESETS } from './presets.js';
import { incomesFor } from './sim.js';
import { stringify } from '../../../packages/core/src/index.js';

export const store = (() => { try { return window.localStorage; } catch { return undefined; } })();
const KEYS = { sim: 'fl2:fin:sim', ticks: 'fl2:fin:ticks', set: 'fl2:fin:settings' };

const readJson = (k, d) => { try { const v = JSON.parse(store?.getItem(k) ?? 'null'); return v ?? d; } catch { return d; } };
const writeJson = (k, v) => { try { store?.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// ---- settings (display only) ----
export const settings = { grouping: 'indian', ...readJson(KEYS.set, {}) };
if (settings.grouping !== 'indian' && settings.grouping !== 'western') settings.grouping = 'indian';
config.grouping = settings.grouping;
export function saveSettings() { config.grouping = settings.grouping; return writeJson(KEYS.set, settings); }

// ---- plan + payout ----
const saved = loadState(store);
export const plan = { plan: saved?.plan ?? structuredClone(DEFAULT_PRESET.plan), payout: saved?.payout ?? BigInt(DEFAULT_PRESET.payout) };
/** Persist the current plan and payout. Returns false when browser storage is blocked. */
export const savePlan = () => saveState(store, plan.plan, plan.payout, null);
export const setPlan = (p, payout) => { plan.plan = p; if (payout != null) plan.payout = payout; return savePlan(); };
export const sameJson = (a, b) => stringify(a) === stringify(b);
export const presetIdOf = (p) => PRESETS.find((x) => sameJson(x.plan, p))?.id ?? null;

// ---- simulator setup ----
const defSim = () => ({ style: 'feast', avg: 150000, incomes: incomesFor('feast', 150000), goal: { name: 'Travel fund', bucketId: '', amount: 100000 }, month: 0 });
export const sim = { ...defSim(), ...readJson(KEYS.sim, {}) };
if (!Array.isArray(sim.incomes) || sim.incomes.length !== 12) sim.incomes = incomesFor('feast', 150000);
export const saveSim = () => writeJson(KEYS.sim, sim);
/** Monthly incomes in paise. Bad text counts as zero. */
export const simIncomes = () => sim.incomes.map((t) => parseRupees(t) ?? 0n);

// ---- ticks on the report checklist, keyed by source ("now" or "m3") ----
export const ticks = readJson(KEYS.ticks, {});
export const saveTicks = () => writeJson(KEYS.ticks, ticks);

/** Remove every fl2:fin: key (theme is shared by the whole site and stays). */
export function resetAll() {
  clearState(store);
  for (const k of Object.values(KEYS)) { try { store?.removeItem(k); } catch { /* ignore */ } }
}
export function exportAll() {
  return stringify({ format: 'fin-cascade-backup', version: 2, plan: plan.plan, payout: plan.payout.toString(), sim, settings }, 2);
}
export const show = fmt;

/** Next animation frame, with a timer fallback for hidden tabs and headless virtual time. */
export function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(go); setTimeout(go, 80); }
/** At most one call per frame. */
export function once(fn) { let q = false; return () => { if (q) return; q = true; nextFrame(() => { q = false; fn(); }); }; }

/** Download text as a file. */
export function download(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Kind palette in one place so charts, coins and bars agree. CSS reads the same names (--k-*). */
export const KIND_ORDER = ['tax', 'bills', 'savings', 'invest', 'spend', 'profit', 'other'];
