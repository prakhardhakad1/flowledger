import { FlowLedgerError } from './errors.js';

/**
 * Parse a non-negative integer amount (minor units).
 * Accepts bigint, a safe integer number, or a decimal digit string.
 * @param {unknown} v
 * @param {string} [where] used in the error message
 * @returns {bigint}
 */
export function parseAmount(v, where = 'amount') {
  let out;
  if (typeof v === 'bigint') out = v;
  else if (typeof v === 'number' && Number.isSafeInteger(v)) out = BigInt(v);
  else if (typeof v === 'string' && /^\d+$/.test(v)) out = BigInt(v);
  else throw new FlowLedgerError('BAD_AMOUNT', `${where}: expected a non-negative integer (minor units), got ${JSON.stringify(String(v))}`, { path: where });
  if (out < 0n) throw new FlowLedgerError('BAD_AMOUNT', `${where}: must not be negative`, { path: where });
  return out;
}

function group(digits, grouping, sep) {
  if (digits.length <= 3) return digits;
  if (grouping === 'indian') {
    const last3 = digits.slice(-3);
    let rest = digits.slice(0, -3);
    const parts = [];
    while (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) parts.unshift(rest);
    return parts.join(sep) + sep + last3;
  }
  return digits.replace(/\B(?=(\d{3})+$)/g, sep);
}

/**
 * Format minor units. Indian: 12,34,567.89. Western: 1,234,567.89.
 * @param {bigint} minor
 * @param {{decimals?: number, grouping?: 'indian'|'western', symbol?: string, sep?: string, dot?: string}} [o]
 */
export function formatAmount(minor, o = {}) {
  const { decimals = 2, grouping = 'western', symbol = '', sep = ',', dot = '.' } = o;
  const v = BigInt(minor);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const s = abs.toString().padStart(decimals + 1, '0');
  const whole = decimals ? s.slice(0, -decimals) : s;
  const frac = decimals ? s.slice(-decimals) : '';
  return (neg ? '-' : '') + symbol + group(whole, grouping, sep) + (decimals ? dot + frac : '');
}

/** Paise -> "₹12,34,567.89" */
export const formatINR = (paise) => formatAmount(paise, { decimals: 2, grouping: 'indian', symbol: '\u20B9' });

/** Micro-credits -> "1,234.500000" */
export const formatCredits = (micro) => formatAmount(micro, { decimals: 6, grouping: 'western' });
