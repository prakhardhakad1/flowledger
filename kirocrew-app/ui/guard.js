// Budget Guard page: policy -> core allocate -> Sankey, proof, pool table with spend headroom.
import { parseGraph, allocate, validateGraph, layoutSankey, renderSankeySvg, formatCredits } from '../vendor/core/src/index.js';
import { headroom } from '../vendor/mcp-server/src/headroom.js';

const $ = (id) => document.getElementById(id);
const KEY = 'flowledger.budgetguard.v1'; // localStorage holds text only, never BigInt
const params = new URLSearchParams(location.search);
let defaultText = '';
let spent = {}; // sink id -> decimal-string micro-credits
const el = (tag, props = {}, text) => { const e = Object.assign(document.createElement(tag), props); if (text !== undefined) e.textContent = text; return e; };

/** "12.5" credits -> 12500000n micro. Up to 6 decimals, no signs. Returns null when invalid. */
export function creditsToMicro(s) {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(s).trim());
  return m ? BigInt(m[1]) * 1000000n + BigInt((m[2] ?? '').padEnd(6, '0') || '0') : null;
}

function render() {
  const status = $('status');
  let graph;
  try { graph = parseGraph($('policy').value); } catch (e) { return fail(`${e.code || 'ERROR'}: ${e.message}`); }
  const v = validateGraph(graph);
  if (!v.ok) return fail(v.errors.map((x) => `${x.code}: ${x.message}`).join(' | '));
  let result;
  try { result = allocate(graph); } catch (e) { return fail(`${e.code || 'ERROR'}: ${e.message}`); }
  status.textContent = 'Policy is valid.'; status.className = '';
  try { localStorage.setItem(KEY, $('policy').value); } catch { /* storage may be blocked */ }

  const sinkSum = Object.values(result.sinks).reduce((a, x) => a + BigInt(x), 0n);
  const ok = sinkSum + BigInt(result.unallocated) === BigInt(result.total);
  $('proof').textContent = `${ok ? 'HOLDS' : 'BROKEN'}: ${sinkSum} (sinks) + ${result.unallocated} (unallocated) = ${sinkSum + BigInt(result.unallocated)}; total = ${result.total} micro-credits (${formatCredits(BigInt(result.total))} credits)`;

  const layout = layoutSankey(graph, result, { width: 900, height: 420 });
  $('sankey').innerHTML = renderSankeySvg(layout, { title: graph.name || 'Budget', desc: 'Flow of the credit budget into pools', format: (n) => formatCredits(BigInt(n)) });

  const tb = $('pools').tBodies[0]; tb.replaceChildren();
  const labels = Object.fromEntries(graph.nodes.map((n) => [n.id, n.label || n.id]));
  const spentMicro = {};
  for (const [k, raw] of Object.entries(spent)) if (k in result.sinks) { const m = creditsToMicro(raw); if (m !== null) spentMicro[k] = m; }
  const h = headroom(result.sinks, spentMicro);
  for (const r of h.sinks) {
    const tr = el('tr');
    tr.append(el('th', { scope: 'row' }, labels[r.sink]), el('td', { className: 'n' }, formatCredits(r.allocated)));
    const inp = el('input', { type: 'text', inputMode: 'decimal', value: spent[r.sink] ?? '', placeholder: '0', id: `sp-${r.sink}` });
    inp.setAttribute('aria-label', `Credits spent in ${labels[r.sink]}`);
    inp.addEventListener('change', () => { spent[r.sink] = inp.value; render(); $(`sp-${r.sink}`)?.focus(); });
    const bad = (spent[r.sink] ?? '') !== '' && creditsToMicro(spent[r.sink]) === null;
    const tdIn = el('td', { className: 'n' }); tdIn.append(inp); if (bad) tdIn.append(el('div', { className: 'bad' }, 'Use a number like 12.5'));
    const pct = Math.min(100, r.usedBps / 100);
    const tdBar = el('td', { className: 'n' }); const bar = el('span', { className: 'bar' }); const i = el('i'); i.style.width = pct + '%'; bar.append(i);
    tdBar.append(bar, `${(r.usedBps / 100).toFixed(1)}%`);
    tr.append(tdIn, el('td', { className: 'n' }, (r.remaining < 0n ? '-' : '') + formatCredits(r.remaining < 0n ? -r.remaining : r.remaining)), tdBar,
      el('td', { className: `st st-${r.status}` }, r.status === 'over' ? 'OVER' : r.status === 'warn' ? 'WARN' : 'OK'));
    tb.append(tr);
  }
  document.documentElement.dataset.ready = '1';
  function fail(msg) { status.textContent = msg; status.className = 'bad'; document.documentElement.dataset.ready = 'err'; $('proof').textContent = 'Not computed. Fix the policy above; the numbers below are cleared so they cannot be mistaken for this policy.'; $('sankey').replaceChildren(); $('pools').tBodies[0].replaceChildren(); }
}

async function init() {
  defaultText = await (await fetch('../policy/budget-guard.policy.json')).text();
  let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
  $('policy').value = saved || defaultText;
  if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme');
  if (params.get('spent')) try { const s = JSON.parse(params.get('spent')); if (s && typeof s === 'object' && !Array.isArray(s)) spent = s; } catch { /* ignore */ }
  $('run').addEventListener('click', render);
  $('reset').addEventListener('click', () => { $('policy').value = defaultText; spent = {}; render(); });
  $('theme').addEventListener('click', () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; });
  render();
}
init().catch((e) => { $('status').textContent = 'Could not load: ' + e.message; });


