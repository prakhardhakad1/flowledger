// Reports: slice-by-slice credit trace, routing JSON, CSV, core audit trail, proof badge.
import { $ } from '../../../shared/ui.js';
import { routingText } from './policy.js';
import { runCsv } from './outputs.js';
import { sliceTrace, sliceText } from './trace.js';
import { fmtMicro } from './units.js';
import { h, fill } from './ui/dom.js';
import { S, fmt, model, download, slug, poolColor } from './common.js';

const M = model();
const say = (t) => { $('#x-msg').textContent = t; };
const q = new URLSearchParams(location.search);

if (!M.ok) {
  $('#proof').className = 'proof-badge bad'; $('#proof').textContent = 'The saved policy has errors: ' + M.errors[0].message;
  for (const id of ['x-route', 'x-csv', 'aud-t']) $('#' + id).disabled = true;
  fill($('#detail'), h('p', { class: 'muted' }, 'Fix the policy in the Policy Studio to see the trace.'));
} else {
  const { P, frames, N } = M;
  const slices = sliceTrace(P, frames);
  const idx = new Map(P.pools.map((p, i) => [p.id, i]));
  const colorOf = (s) => (s.parts.length ? poolColor(idx.get(s.parts.reduce((a, b) => (b.amount > a.amount ? b : a)).ranOn)) : null);
  const els = slices.map((s, i) => h('button', { type: 'button', class: `slice ${s.status}`, style: colorOf(s) ? `--c:${colorOf(s)}` : null, 'aria-pressed': 'false', 'aria-label': `Slice ${s.k}: ${s.status}`, title: `Slice ${s.k}`, onclick: () => pick(i, true) }));
  fill($('#slices'), els);
  fill($('#legend'), [...P.pools.map((p, i) => h('li', { style: `--c:${poolColor(i)}` }, h('span', { class: 'sw' }), `${p.label} paid`)), h('li', null, 'Empty = not spent in this run'), h('li', null, 'Striped = reserve')]);
  let sel = -1;
  function pick(i, focus) {
    sel = i; const s = slices[i];
    els.forEach((e, k) => e.setAttribute('aria-pressed', String(k === i)));
    $('#detail').style.setProperty('--c', colorOf(s) ?? 'var(--faint)');
    fill($('#detail'), h('h3', null, `Slice ${s.k} of 100`), h('p', { style: 'margin:0' }, sliceText(s, P, fmt)),
      s.parts.length ? h('ol', null, s.parts.slice(0, 6).map((p) => h('li', null, `Task ${p.n} "${p.label}": ${fmt(p.amount)} credits, ${p.kind === 'downgrade' ? 'downgraded from' : 'ran in'} ${p.kind === 'downgrade' ? P.pools[idx.get(p.pool)].label + ' to' : ''} ${P.pools[idx.get(p.ranOn)].label} on ${P.models[P.pools[idx.get(p.ranOn)].model].label}`))) : null,
      s.parts.length > 6 ? h('p', { class: 'hint' }, `and ${s.parts.length - 6} more tasks`) : null);
    if (focus) els[i].focus();
  }
  $('#slices').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 20, ArrowUp: -20 }[e.key];
    if (d && sel >= 0) { e.preventDefault(); pick(Math.max(0, Math.min(99, sel + d)), true); }
  });
  const firstSpill = slices.findIndex((s) => s.parts.some((p) => p.kind === 'downgrade'));
  pick(Math.min(99, Math.max(0, Number(q.get('slice')) - 1 || (firstSpill >= 0 ? firstSpill : 0))), false);

  const pr = frames[N].proof;
  $('#proof').className = 'proof-badge ' + (pr.ok ? '' : 'bad');
  fill($('#proof'), h('span', { class: 'pb' }, pr.ok ? '\u2713 EXACT' : '\u2715 BROKEN'), h('span', { class: 'pf' }, `sum(pools) ${fmtMicro(pr.pools)} + unallocated ${fmtMicro(pr.unallocated)} = budget ${fmtMicro(pr.budget)} micro-credits, checked on all ${N + 1} ticks: ${frames.every((f) => f.proof.ok) ? 'every one holds' : 'one failed'}`));
  $('#pf-sub').textContent = `${P.name}, seed ${S.seed}`;

  $('#route-pre').textContent = routingText(P);
  const base = slug(P.name);
  $('#x-route').onclick = () => { download(`routing-policy-${base}.json`, 'application/json', routingText(P) + '\n'); say('Downloaded the routing policy.'); };
  $('#x-csv').onclick = () => { download(`run-${base}-${slug(S.seed)}.csv`, 'text/csv;charset=utf-8', runCsv(P, frames, M.ungov)); say('Downloaded the run as CSV.'); };
  $('#x-pol').onclick = () => { download(`policy-${base}.json`, 'application/json', JSON.stringify(S.obj, null, 2) + '\n'); say('Downloaded the editable policy.'); };

  const aud = $('#aud-t'); aud.max = String(N); aud.value = String(N);
  const drawAudit = () => {
    const n = Number(aud.value); $('#aud-n').textContent = `task ${n} / ${N}`; aud.setAttribute('aria-valuetext', `task ${n}`);
    const tr = frames[n].result.trace ?? [];
    $('#audit').textContent = tr.length ? tr.map((x) => `${x.n}. [${x.kind}] ${x.node}${x.edge ? ' / ' + x.edge : ''}  ${x.amount}  ${x.why}`).join('\n') : 'No trace for this task.';
  };
  aud.oninput = drawAudit; drawAudit();
}
