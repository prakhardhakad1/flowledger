import { parseGraph, allocate, validateGraph, stringify, formatINR } from '../packages/core/src/index.js';
import { $, esc, url, codeBlocks } from '../shared/ui.js';
import { sumProof } from '../shared/sankey-frame.js';
import { reveal } from '../shared/motion.js';

const graph = parseGraph(await (await fetch(url('packages/core/examples/freelancer.json'))).text());
const money = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, formatINR(v)]));
const TOOLS = [
  { name: 'flowledger_validate', args: 'graph', desc: 'Check a graph. Returns ok and the list of errors.', run: () => validateGraph(graph) },
  { name: 'flowledger_allocate', args: 'graph, inputs?', desc: 'Run the graph. Returns the full result with trace.', run: () => { const r = allocate(graph); return { total: r.total, sinks: r.sinks, unallocated: r.unallocated, trace: `${r.trace.length} steps` }; } },
  { name: 'flowledger_explain', args: 'graph, inputs?, decimals?', desc: 'A numbered plain-English trace plus sink totals.', run: () => { const r = allocate(graph); return { trace: r.trace.slice(0, 5).map((s) => `${s.n}. ${s.why}`), sinks: money(r.sinks) }; } },
  { name: 'flowledger_diff', args: 'graphA, graphB, inputs?', desc: 'Per-sink change between two graphs or two inputs. Shown here: income 1,50,000 vs 2,00,000.', run: () => { const a = allocate(graph, { income: 15000000n }), b = allocate(graph, { income: 20000000n }); return Object.fromEntries(Object.keys(a.sinks).map((k) => [k, { a: formatINR(a.sinks[k]), b: formatINR(b.sinks[k]), change: formatINR(b.sinks[k] - a.sinks[k]) }])); } },
  { name: 'flowledger_prove', args: 'graph, inputs?', desc: 'Holds or not: sum(sinks) + unallocated = total, with per-node checks.', run: () => { const p = sumProof(allocate(graph)); return { holds: p.ok, equation: `${formatINR(p.sinks)} + ${formatINR(p.unallocated)} = ${formatINR(p.total)}` }; } },
  { name: 'flowledger_headroom', args: 'graph, inputs?, spent', desc: 'How much is left in each sink after spending. Shown here: spent 10,000 from tax.', run: () => { const r = allocate(graph); const spent = 1000000n; const t = r.sinks.tax; return { tax: { allocated: formatINR(t), spent: formatINR(spent), remaining: formatINR(t - spent), usedBps: Number((spent * 10000n) / t), status: spent * 10n >= t * 8n ? 'warn' : 'ok' } }; } },
];
$('#tools').innerHTML = TOOLS.map((t, i) => `<div class="card tool reveal"><div class="row between"><h3 class="mono" style="font-size:1.05rem;margin:0">${t.name}</h3><button class="btn btn-sm" data-i="${i}" aria-expanded="false">Try</button></div><p class="muted" style="margin:8px 0 0">${esc(t.desc)} <span class="faint">Args: <code>${esc(t.args)}</code></span></p><div class="code out" hidden><pre></pre></div></div>`).join('');
$('#tools').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  const card = b.closest('.tool'), out = $('.out', card);
  const open = out.hidden;
  out.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.textContent = open ? 'Hide' : 'Try';
  if (open) $('pre', out).textContent = stringify(TOOLS[b.dataset.i].run(), 2);
});
codeBlocks(); reveal();
