// Save, load, import and export. Amounts are digit strings, so plain JSON is safe; core `stringify` is used anyway.
import { stringify } from '../../../packages/core/src/index.js';
import { analyze } from './plan.js';

const KEY = 'fl2:fin:plan';
const OLD_KEY = 'fincascade.v1'; // v1 single-page app; read once, then saved under KEY
const FORMAT = 'fin-cascade-plan';

/** @param {import('./plan.js').Plan} plan @param {bigint} payout */
export function exportText(plan, payout) {
  return stringify({ format: FORMAT, version: 1, payout: payout.toString(), plan }, 2);
}

/**
 * Read an exported file or a bare plan. Never throws.
 * @param {string} text
 * @returns {{ok:true,plan:import('./plan.js').Plan,payout:bigint|null}|{ok:false,message:string}}
 */
export function importText(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { return { ok: false, message: `This is not valid JSON: ${e.message}` }; }
  const wrapped = o && o.format === FORMAT;
  const a = analyze(wrapped ? o.plan : o);
  if (!a.plan) return { ok: false, message: a.issues[0]?.message ?? 'This plan is not valid.' };
  let payout = null;
  if (wrapped && typeof o.payout === 'string' && /^\d{1,15}$/.test(o.payout)) payout = BigInt(o.payout);
  return { ok: true, plan: a.plan, payout };
}

/** @param {Storage|undefined} store */
export function saveState(store, plan, payout, theme) {
  try { store?.setItem(KEY, stringify({ format: FORMAT, version: 1, payout: payout.toString(), plan, theme })); return true; } catch { return false; }
}

/** @param {Storage|undefined} store @returns {{plan,payout,theme}|null} */
export function loadState(store) {
  try {
    const raw = store?.getItem(KEY) ?? store?.getItem(OLD_KEY);
    if (!raw) return null;
    const r = importText(raw);
    if (!r.ok) return null;
    const theme = JSON.parse(raw).theme;
    return { plan: r.plan, payout: r.payout, theme: theme === 'light' || theme === 'dark' ? theme : null };
  } catch { return null; }
}

export function clearState(store) { try { store?.removeItem(KEY); store?.removeItem(OLD_KEY); } catch { /* ignore */ } }
