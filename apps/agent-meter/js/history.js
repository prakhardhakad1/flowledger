// Run History: saved runs replay from policy + seed; compare any two, scrubbing through time.
import { $, toast } from '../../../shared/ui.js';
import { h, fill } from './ui/dom.js';
import { evaluate, compareRuns, sampleRuns } from './runs.js';
import { summarize } from './sim.js';
import { pctNum } from './units.js';
import { S, fmt, getRuns, setRuns, store } from './common.js';

let runs = getRuns();
const q = new URLSearchParams(location.search);
let a = q.get('a') ?? runs[0]?.id, b = q.get('b') ?? runs[1]?.id ?? runs[0]?.id, t = 1e9;
const cache = new Map();
const ev = (rec) => { if (!cache.has(rec.id)) cache.set(rec.id, evaluate(rec)); return cache.get(rec.id); };
const find = (id) => runs.find((r) => r.id === id);
const when = (ts) => new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function list() {
  $('#runs-count').textContent = `${runs.length} of 12`;
  fill($('#runs'), runs.length ? runs.map((r) => {
    const E = ev(r), s = E?.sum;
    return h('div', { class: 'run' + (r.id === a ? ' a' : '') + (r.id === b ? ' b' : '') },
      h('div', null, h('h3', null, r.name, r.id === a ? ' (A)' : '', r.id === b ? ' (B)' : ''),
        h('div', { class: 'meta' }, E ? `seed ${r.seed} \u00B7 ${when(r.ts)} \u00B7 saved ${fmt(s.saved)} \u00B7 ${s.completed}/${E.N} tasks` : `seed ${r.seed} \u00B7 policy no longer valid`)),
      h('div', { class: 'acts' },
        h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(r.id === a), onclick: () => { a = r.id; draw(); } }, 'Set as A'),
        h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(r.id === b), onclick: () => { b = r.id; draw(); } }, 'Set as B'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { S.obj = JSON.parse(JSON.stringify(r.policy)); S.seed = r.seed; try { store?.setItem('fl2:am:state', JSON.stringify({ obj: S.obj, seed: S.seed, units: S.units })); } catch { /* ignore */ } location.href = 'index.html'; } }, 'Open'),
        h('button', { class: 'btn btn-sm btn-danger', type: 'button', 'aria-label': `Remove ${r.name}`, onclick: () => { runs = runs.filter((x) => x.id !== r.id); setRuns(runs); if (a === r.id) a = runs[0]?.id; if (b === r.id) b = runs[1]?.id ?? runs[0]?.id; draw(); } }, 'Remove')));
  }) : h('div', { class: 'empty' }, 'No runs saved.'));
}

function chart(A, B, tk) {
  const W = 800, H = 230, L = 50, R = 12, T = 14, Bm = 26, N = Math.max(A.N, B.N);
  const maxV = [A.policy.budget, B.policy.budget, A.sum.ungovDemand, B.sum.ungovDemand].reduce((x, y) => (x > y ? x : y));
  const x = (i) => L + ((W - L - R) * i) / N;
  const y = (v) => T + (H - T - Bm) * (1 - Number((v * 10000n) / (maxV || 1n)) / 10000);
  const line = (E, cls) => { const pts = []; for (let i = 0; i <= Math.min(E.N, tk); i++) pts.push(`${x(i).toFixed(1)},${y(E.frames[i].spentTotal).toFixed(1)}`); return `<polyline class="ln ${cls}" points="${pts.join(' ')}"/>`; };
  const grid = [0, .5, 1].map((p) => { const v = (maxV * BigInt(Math.round(p * 100))) / 100n; return `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${y(v).toFixed(1)}" dy=".35em" text-anchor="end">${fmt(v)}</text>`; }).join('');
  $('#chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative governed spend, run A against run B, up to task ${tk}. A ends at ${fmt(A.sum.governedSpent)}, B at ${fmt(B.sum.governedSpent)}.">${grid}
<line class="bud" x1="${L}" x2="${W - R}" y1="${y(A.policy.budget).toFixed(1)}" y2="${y(A.policy.budget).toFixed(1)}"/>
<polyline class="ln ghost" style="stroke:var(--accent)" points="${Array.from({ length: A.N + 1 }, (_, i) => `${x(i).toFixed(1)},${y(A.frames[i].spentTotal).toFixed(1)}`).join(' ')}"/>
<polyline class="ln ghost" style="stroke:var(--accent-2)" points="${Array.from({ length: B.N + 1 }, (_, i) => `${x(i).toFixed(1)},${y(B.frames[i].spentTotal).toFixed(1)}`).join(' ')}"/>
${line(A, 'gov').replace('class="ln gov"', 'class="ln" style="stroke:var(--accent)"')}${line(B, 'gov').replace('class="ln gov"', 'class="ln" style="stroke:var(--accent-2)"')}
<line class="cur" x1="${x(Math.min(tk, N)).toFixed(1)}" x2="${x(Math.min(tk, N)).toFixed(1)}" y1="${T}" y2="${H - Bm}"/>
<text class="ax" x="${L}" y="${H - 6}">task 0</text><text class="ax" x="${W - R}" y="${H - 6}" text-anchor="end">task ${N}</text></svg>`;
}

function draw() {
  list();
  const ra = find(a), rb = find(b), A = ra && ev(ra), B = rb && ev(rb);
  const ok = !!(A && B);
  $('#empty').classList.toggle('hidden', ok); $('#compare').classList.toggle('hidden', !ok);
  $('#scrub').disabled = !ok;
  if (!ok) return;
  const N = Math.max(A.N, B.N), tk = Math.min(t, N);
  const sc = $('#scrub'); sc.max = String(N); sc.value = String(tk); sc.setAttribute('aria-valuetext', `task ${tk}`);
  $('#tickout').textContent = `task ${tk} / ${N}`;
  const at = (E) => summarize(E.policy, E.frames, E.ungov, Math.min(tk, E.N));
  const sa = at(A), sb = at(B);
  const col = (cls, tag, r, s) => h('div', { class: 'vs-col ' + cls }, h('span', { class: 'pill' }, tag), h('h3', null, r.name), h('div', { class: 'meta muted num' }, `seed ${r.seed}`),
    h('div', { class: 'vs-big' }, fmt(s.saved < 0n ? 0n : s.saved)), h('div', { class: 'muted' }, 'credits saved'),
    h('p', { class: 'muted' }, `${s.completed} tasks done, ${s.downgraded} downgraded, ${s.deferred} deferred. Spent ${fmt(s.governedSpent)}.`));
  fill($('#vs'), col('', 'A', ra, sa), col('b', 'B', rb, sb));
  chart(A, B, tk);
  const rows = compareRuns({ ...A, sum: sa }, { ...B, sum: sb });
  const tbl = $('#dtable');
  const sign = (d, kind) => (d === 0n ? '0' : (d > 0n ? '+' : '-') + (kind === 'count' ? (d < 0n ? -d : d).toString() : fmt(d < 0n ? -d : d)));
  const cls = (r) => (r.delta === 0n || r.better === 'none' ? '' : (r.delta > 0n) === (r.better === 'higher') ? 'good' : 'badc');
  fill(tbl, h('caption', { class: 'sr-only' }, 'Run A against run B'), h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Measure'), h('th', { scope: 'col' }, 'A'), h('th', { scope: 'col' }, 'B'), h('th', { scope: 'col' }, 'B minus A'))),
    h('tbody', null, rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: 'num' }, r.kind === 'count' ? String(r.a) : fmt(r.a)), h('td', { class: 'num' }, r.kind === 'count' ? String(r.b) : fmt(r.b)), h('td', { class: 'num ' + cls(r) }, sign(r.delta, r.kind))))));
  const ids = [...new Set([...A.policy.pools.map((p) => p.id), ...B.policy.pools.map((p) => p.id)])];
  const lab = (id) => A.policy.pools.find((p) => p.id === id)?.label ?? B.policy.pools.find((p) => p.id === id)?.label ?? id;
  const spent = (E, id) => E.frames[Math.min(tk, E.N)].spent[id] ?? 0n;
  const mx = ids.flatMap((id) => [spent(A, id), spent(B, id)]).reduce((x, y) => (x > y ? x : y), 1n);
  fill($('#pbars'), ids.map((id) => h('div', { class: 'pb-row' }, h('span', null, lab(id)),
    h('div', { class: 'track', role: 'img', 'aria-label': `${lab(id)} run A ${fmt(spent(A, id))}` }, h('i', { class: 'fa', style: `width:${pctNum(spent(A, id), mx)}%` })),
    h('div', { class: 'track', role: 'img', 'aria-label': `${lab(id)} run B ${fmt(spent(B, id))}` }, h('i', { class: 'fb', style: `width:${pctNum(spent(B, id), mx)}%` })))));
}

$('#scrub').oninput = (e) => { t = Number(e.target.value); draw(); };
$('#clear').onclick = () => { runs = []; setRuns(runs); a = b = undefined; draw(); toast('All runs removed'); };
$('#restore').onclick = () => { runs = sampleRuns(Date.now()); setRuns(runs); cache.clear(); a = runs[0].id; b = runs[2].id; draw(); toast('Sample runs restored'); };
if (q.get('t')) t = Number(q.get('t')) || t;
draw();
