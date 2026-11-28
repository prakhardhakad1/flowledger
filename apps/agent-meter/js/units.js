// Micro-credit math. 1 credit = 1,000,000 micro-credits. All money is BigInt. No floats.

export const MICRO = 1000000n;
export const UNIT_NOTE = 'micro-credits (1 credit = 1,000,000)';

/**
 * Parse credit text to micro-credits. Up to 6 decimals, digits only (commas and one leading "cr" allowed).
 * @param {unknown} text
 * @returns {bigint|null} null when the text is not an exact amount
 */
export function parseCredits(text) {
  if (typeof text === 'bigint') return text >= 0n ? text * MICRO : null;
  if (typeof text !== 'string') return null;
  const t = text.trim().replace(/,/g, '');
  const m = /^(\d{1,15})(?:\.(\d{1,6}))?$/.exec(t);
  if (!m) return null;
  return BigInt(m[1]) * MICRO + BigInt((m[2] ?? '').padEnd(6, '0') || '0');
}

/**
 * Parse a micro-credit integer string ("2500000"). Used by the JSON policy.
 * @param {unknown} v
 * @returns {bigint|null}
 */
export function parseMicro(v) {
  if (typeof v === 'bigint') return v >= 0n ? v : null;
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? BigInt(v) : null;
  if (typeof v !== 'string' || !/^\d{1,30}$/.test(v.trim())) return null;
  return BigInt(v.trim());
}

const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/**
 * Credits text with `dec` decimals (0..6), truncated, never rounded up.
 * @param {bigint} micro
 * @param {number} [dec]
 */
export function fmtCredits(micro, dec = 2) {
  const neg = micro < 0n;
  const a = neg ? -micro : micro;
  const whole = a / MICRO;
  const frac = (a % MICRO).toString().padStart(6, '0').slice(0, dec);
  return (neg ? '-' : '') + group(whole.toString()) + (dec > 0 ? '.' + frac : '');
}

/** Exact credit text (6 decimals trimmed of trailing zeros, at least 2). @param {bigint} micro */
export function creditsText(micro) {
  const s = fmtCredits(micro, 6).replace(/,/g, '');
  return s.replace(/(\.\d{2}\d*?)0+$/, '$1');
}

/** Micro-credits with grouping. @param {bigint} micro */
export function fmtMicro(micro) { return group(micro.toString()); }

/**
 * Cost of tokens at a price per 1M tokens (in micro-credits): ceil(tokens * price / 1e6). Exact.
 * @param {bigint} tokens
 * @param {bigint} pricePerM micro-credits per 1,000,000 tokens
 */
export function tokenCost(tokens, pricePerM) {
  return (tokens * pricePerM + MICRO - 1n) / MICRO;
}

/**
 * @param {{inTokens:bigint,outTokens:bigint}} t
 * @param {{inPerM:bigint,outPerM:bigint}} model
 */
export function taskCost(t, model) {
  return tokenCost(t.inTokens, model.inPerM) + tokenCost(t.outTokens, model.outPerM);
}

/** Percent text from numerator and denominator (BigInt-safe, one decimal). @param {bigint} a @param {bigint} b */
export function pctText(a, b) {
  if (b <= 0n) return '0.0';
  const t = (a * 1000n) / b;
  return `${t / 10n}.${t % 10n}`;
}

/** Clamp a BigInt ratio to 0..100 as a Number for CSS widths. @param {bigint} a @param {bigint} b */
export function pctNum(a, b) {
  if (b <= 0n) return 0;
  const t = Number((a * 10000n) / b) / 100;
  return Math.max(0, Math.min(100, t));
}
