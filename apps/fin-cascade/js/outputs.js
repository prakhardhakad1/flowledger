// Text outputs: transfer checklist and CSV. Pure functions.
import { fmt, fmtExact, pctOf } from './money.js';
import { KIND_LABEL } from './plan.js';

const plain = (p) => fmtExact(p).replace('\u20B9', '').replaceAll(',', '');

/** Stop spreadsheet formula injection from user-chosen names. @param {string} s */
export function csvCell(s) {
  let v = String(s);
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

/**
 * @param {{label:string,kind:string,step:number,amount:bigint}[]} items
 * @param {bigint} payout
 */
export function checklistText(items, payout) {
  const lines = [`Fin Cascade transfer plan for ${fmt(payout)}`, ''];
  for (const i of items) lines.push(`[ ] ${fmt(i.amount)}  ->  ${i.label}`);
  lines.push('', `Total ${fmt(items.reduce((a, i) => a + i.amount, 0n))}`);
  return lines.join('\n');
}

/**
 * @param {{label:string,kind:string,step:number,amount:bigint}[]} items
 * @param {bigint} payout
 */
export function checklistCsv(items, payout) {
  const rows = [['Step', 'Bucket', 'Type', 'Amount (INR)', 'Paise', 'Share of payout']];
  for (const i of items) rows.push([i.step === 0 ? 'GST' : i.step === 99 ? '-' : i.step, i.label, KIND_LABEL[i.kind] ?? i.kind, plain(i.amount), i.amount, pctOf(i.amount, payout)]);
  rows.push(['', 'Total', '', plain(items.reduce((a, i) => a + i.amount, 0n)), '', '']);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
