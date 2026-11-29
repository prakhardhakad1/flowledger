import { parseGraph, allocate, validateGraph, stringify, FlowLedgerError } from '../packages/core/src/index.js';
import { mountSankey, fmt, sumProof } from '../shared/sankey-frame.js';
import { $, esc, url, tabs, copyText, toast, raf } from '../shared/ui.js';
import { reveal } from '../shared/motion.js';

const ed = $('#editor'), status = $('#status'), fmtSel = $('#fmt'), exSel = $('#example'), inputsBox = $('#inputs');
const sk = mountSankey($('#pg-sankey'), { title: 'Playground graph', format: (v, narrow) => (fmtSel.value === 'inr' ? (narrow ? fmt.inrCompact(v) : fmt.inr(v)) : fmt[fmtSel.value](v)), caption: 'Flows in your graph' });
tabs($('#pg-tabs').parentElement);
const overrides = {};
let sourceKey = '';

const b64e = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

const BREAKS = [
  { name: 'a cycle', g: { nodes: [{ id: 's', type: 'source', amount: '1000' }, { id: 'a', type: 'bucket' }, { id: 'b', type: 'bucket' }, { id: 'z', type: 'sink' }], edges: [{ from: 's', to: 'a', mode: 'remainder' }, { from: 'a', to: 'b', mode: 'remainder' }, { from: 'b', to: 'a', mode: 'remainder' }, { from: 'b', to: 'z', mode: 'remainder', tier: 1 }] } },
  { name: 'an unknown node', g: { nodes: [{ id: 's', type: 'source', amount: '1000' }, { id: 'z', type: 'sink' }], edges: [{ from: 's', to: 'ghost', mode: 'remainder' }] } },
  { name: 'a bad amount', g: { nodes: [{ id: 's', type: 'source', amount: '12.50' }, { id: 'z', type: 'sink' }], edges: [{ from: 's', to: 'z', mode: 'remainder' }] } },
  { name: 'percentages over 100%', g: { nodes: [{ id: 's', type: 'source', amount: '1000' }, { id: 'a', type: 'sink' }, { id: 'b', type: 'sink' }], edges: [{ from: 's', to: 'a', mode: 'percent', bps: 7000 }, { from: 's', to: 'b', mode: 'percent', bps: 6000 }] } },
];
let breakIx = 0;

function show(ok, html) { status.className = `status ${ok ? 'ok' : 'bad'}`; status.innerHTML = html; }
function errList(errs) {
  return `<b>${errs.length === 1 ? 'The core rejected this graph' : `The core found ${errs.length} problems`}</b><ul>${errs.map((e) => `<li><code>${esc(e.code)}</code> ${esc(e.message)}${e.path ? ` <span class="faint">at ${esc(e.path)}</span>` : ''}</li>`).join('')}</ul>`;
}

function syncInputs(graph) {
  const srcs = graph.nodes.filter((n) => n.type === 'source');
  const key = srcs.map((s) => s.id).join(',');
  if (key === sourceKey) return;
  sourceKey = key;
  inputsBox.innerHTML = srcs.map((s) => `<div class="field"><label for="in-${esc(s.id)}">Override ${esc(s.label ?? s.id)} (minor units)</label><input class="input mono" id="in-${esc(s.id)}" data-src="${esc(s.id)}" inputmode="numeric" placeholder="${s.amount ?? 0n}" value="${esc(overrides[s.id] ?? '')}"></div>`).join('');
}

function run() {
  let graph;
  const text = ed.value;
  ed.removeAttribute('aria-invalid');
  try { graph = parseGraph(text); } catch (e) {
    ed.setAttribute('aria-invalid', 'true');
    show(false, errList([{ code: e.code ?? 'ERROR', message: e.message, path: e.details?.path }]));
    return;
  }
  const v = validateGraph(graph);
  if (!v.ok) { ed.setAttribute('aria-invalid', 'true'); show(false, errList(v.errors)); return; }
  syncInputs(graph);
  const inputs = {};
  for (const [id, val] of Object.entries(overrides)) {
    if (val === '' || !graph.nodes.some((n) => n.id === id)) continue;
    if (!/^\d{1,18}$/.test(val)) { show(false, errList([{ code: 'BAD_INPUT', message: `override for ${id} must be digits only`, path: `inputs.${id}` }])); return; }
    inputs[id] = BigInt(val);
  }
  let result;
  try { result = allocate(graph, inputs); } catch (e) { show(false, errList([{ code: e.code ?? 'ERROR', message: e.message }])); return; }
  const p = sumProof(result);
  const f = (x) => (fmtSel.value === 'inr' ? fmt.inr(x) : fmt[fmtSel.value](x));
  show(p.ok, `<span class="pill ${p.ok ? 'ok' : 'bad'}"><span class="dot"></span>${p.ok ? 'exact' : 'MISMATCH'}</span> sum(sinks) + unallocated = <b class="mono">${esc(f(p.lhs))}</b> = total <b class="mono">${esc(f(p.total))}</b>`);
  sk.render(graph, result);
  $('#trace').innerHTML = result.trace.map((s) => `<li><span class="mono n">${s.n}</span><span>${esc(s.why)}</span></li>`).join('') || '<li class="muted">No steps.</li>';
  $('#json-out').textContent = stringify(result, 2);
}
const go = raf(run);

async function loadExample(name) {
  const txt = await (await fetch(url(`packages/core/examples/${name}.json`))).text();
  ed.value = JSON.stringify(JSON.parse(txt), null, 2);
  fmtSel.value = name === 'agent-budget' ? 'credits' : 'inr';
  for (const k of Object.keys(overrides)) delete overrides[k];
  sourceKey = ''; run();
}

ed.addEventListener('input', go);
fmtSel.addEventListener('change', run);
exSel.addEventListener('change', () => loadExample(exSel.value));
inputsBox.addEventListener('input', (e) => { const id = e.target.dataset.src; if (id) { overrides[id] = e.target.value.trim(); go(); } });
$('#format').addEventListener('click', () => { try { ed.value = JSON.stringify(JSON.parse(ed.value), null, 2); run(); } catch { toast('Fix the JSON first', 'bad'); } });
$('#break').addEventListener('click', () => { const b = BREAKS[breakIx++ % BREAKS.length]; ed.value = JSON.stringify(b.g, null, 2); sourceKey = ''; run(); toast(`Broken on purpose: ${b.name}`, 'bad'); });
$('#share').addEventListener('click', () => {
  const u = `${location.origin}${location.pathname}#g=${b64e(ed.value)}&f=${fmtSel.value}`;
  history.replaceState(null, '', `#g=${b64e(ed.value)}&f=${fmtSel.value}`);
  copyText(u, 'Share link copied');
});

const h = new URLSearchParams(location.hash.slice(1));
if (h.get('g')) { try { ed.value = b64d(h.get('g')); if (h.get('f')) fmtSel.value = h.get('f'); run(); } catch { await loadExample('freelancer'); toast('Could not read the shared link', 'bad'); } }
else await loadExample('freelancer');
reveal();
