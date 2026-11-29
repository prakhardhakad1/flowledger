// Rupee text <-> paise BigInt. No Number is used for money.
import { formatAmount } from '../../../packages/core/src/index.js';

/** Display setting: 'indian' (lakh/crore grouping) or 'western'. The Settings page changes it. */
export const config = { grouping: 'indian' };

/**
 * Parse rupee text like "1,50,000", "₹18000.5" or "0.05" into paise.
 * @param {string} text
 * @returns {bigint|null} null when the text is not a valid amount (empty included)
 */
export function parseRupees(text) {
  const t = String(text ?? '').replace(/[\s,\u20B9]/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  return BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
}

/**
 * Parse percent text like "15" or "12.5" into basis points (integer 0..10000).
 * @param {string} text
 * @returns {number|null}
 */
export function parsePercent(text) {
  const t = String(text ?? '').replace(/[\s%]/g, '');
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const bps = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return bps <= 10000 ? bps : null;
}

/** bps -> "12.5" (no trailing zeros). @param {number} bps */
export function bpsToText(bps) {
  const whole = Math.floor(bps / 100);
  const frac = String(bps % 100).padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** Paise -> rupee input text, no grouping: "18000" or "18000.50". @param {bigint} p */
export function paiseToText(p) {
  const r = p / 100n, f = p % 100n;
  return f === 0n ? r.toString() : `${r}.${f.toString().padStart(2, '0')}`;
}

/** Display: ₹1,50,000 (whole rupees) or ₹1,50,000.50. @param {bigint} p */
export function fmt(p) {
  return p % 100n === 0n
    ? formatAmount(p / 100n, { decimals: 0, grouping: config.grouping, symbol: '\u20B9' })
    : formatAmount(p, { decimals: 2, grouping: config.grouping, symbol: '\u20B9' });
}

/** Always two decimals, for proofs. @param {bigint} p */
export const fmtExact = (p) => formatAmount(p, { decimals: 2, grouping: config.grouping, symbol: '\u20B9' });

/** Share of total as text with one decimal, integer math. @param {bigint} part @param {bigint} total */
export function pctOf(part, total) {
  if (total <= 0n) return '0%';
  const t = (part * 1000n) / total;
  const s = `${t / 10n}.${t % 10n}`;
  return `${s.endsWith('.0') ? s.slice(0, -2) : s}%`;
}
