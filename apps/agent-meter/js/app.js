// Agent Meter: state, transport, rendering. All money is BigInt micro-credits.
import { parsePolicy, buildGraph, reserveOf, sharesOf, routingText } from './policy.js';
import { PRESETS, presetPolicy } from './presets.js';
import { genTasks, runGoverned, runUngoverned, summarize } from './sim.js';
import { runCsv } from './outputs.js';
import { fmtCredits, fmtMicro, pctNum, pctText } from './units.js';
import { h, fill } from './ui/dom.js';
import { renderFlow } from './ui/sankey-view.js';
import { renderChart, tickFromX } from './ui/chart.js';
import { mountEditor } from './ui/editor.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const q = new URLSearchParams(location.search);
const KEY = 'agent-meter.v1';

/** @type {any} */
const S = {
  obj: presetPolicy('solo'), policy: null, errors: [], warnings: [], seed: 'kiroween',
  tasks: [], frames: [], ungov: [], tick: 0, playing: false, delay: 60,
  theme: 'dark', units: 'credits', view: 'dia', logAll: false, shares: {}, reserve: 0n,
};

// ---------- persistence (strings only, never BigInt) ----------
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s?.obj) S.obj = s.obj;
    if (s?.seed) S.seed = String(s.seed);
    if (s?.theme) S.theme = s.theme;
    if (s?.units) S.units = s.units;
  } catch { /* corrupt storage: keep defaults */ }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify({ obj: S.obj, seed: S.seed, theme: S.theme, units: S.units })); } catch { /* private mode */ } }

// ---------- formatting ----------
const fmt = (v) => (S.units === 'micro' ? fmtMicro(v) : fmtCredits(v, 2));
const unitTxt = () => (S.units === 'micro' ? 'micro-credits' : 'credits');
const mono = (t) => h('span', { class: 'mono' }, t);

// ---------- model ----------
function recompute() {
  const r = parsePolicy(S.obj);
  S.errors = r.errors; S.warnings = r.warnings;
  if (r.policy) {
    S.policy = r.policy;
    S.tasks = genTasks(r.policy, S.seed);
    S.frames = runGoverned(r.policy, S.tasks);
    S.ungov = runUngoverned(r.policy, S.tasks);
    S.shares = sharesOf(r.policy); S.reserve = reserveOf(r.policy);
    S.tick = Math.min(S.tick, S.tasks.length);
  }
  renderRoutePreview();
}
let timer = 0;
function onEdit() { save(); clearTimeout(timer); timer = setTimeout(() => { recompute(); render(); ed.renderErrors(); }, 120); }

// ---------- transport ----------
let loop = 0;
function setPlaying(on) {
  S.playing = on && !!S.policy;
  clearTimeout(loop);
  if (S.playing) { if (S.tick >= S.tasks.length) S.tick = 0; tick(); }
  renderTransport();
}
function tick() {
  if (!S.playing) return;
  if (S.tick >= S.tasks.length) { setPlaying(false); return; }
  S.tick++; render();
  if (S.tick >= S.tasks.length) { setPlaying(false); return; }
  loop = setTimeout(tick, S.delay);
}
function goto(n) { S.tick = Math.max(0, Math.min(S.tasks.length, n)); render(); }

function renderTransport() {
  const N = S.tasks.length;
  $('play').setAttribute('aria-pressed', String(S.playing));
  $('play-ic').textContent = S.playing ? '\u275A\u275A' : '\u25B6';
  $('play-tx').textContent = S.playing ? 'Pause' : S.tick >= N ? 'Replay' : S.tick > 0 ? 'Resume' : 'Simulate run';
  const sc = /** @type {HTMLInputElement} */ ($('scrub'));
  sc.max = String(N); sc.value = String(S.tick);
  sc.setAttribute('aria-valuetext', `task ${S.tick} of ${N}`);
  $('tickout').textContent = `task ${S.tick} / ${N}`;
  const noPol = !S.policy;
  for (const id of ['play', 'step', 'back', 'reset', 'scrub']) /** @type {HTMLButtonElement} */ ($(id)).disabled = noPol;
}

// ---------- render ----------
function render() {
  if (!S.policy) { renderTransport(); return; }
  const P = S.policy, f = S.frames[S.tick], sum = summarize(P, S.frames, S.ungov, S.tick);
  renderTransport();
  renderHero(P, f, sum);
  renderMeters(P, f);
  renderProof(P, f);
  renderFlowView(P, f);
  renderLog();
  $('chart').innerHTML = renderChart({ budget: P.budget, reserve: S.reserve, frames: S.frames, ungov: S.ungov, tick: S.tick, fmt });
  announce(f);
  $('unit-name').textContent = unitTxt();
}

let lastSr = '';
function announce(f) {
  const e = f.events.find((x) => ['cap', 'err', 'done'].includes(x.level));
  if (e && S.playing && e.text !== lastSr) { lastSr = e.text; $('sr').textContent = e.text; }
}

function renderHero(P, f, s) {
  const N = S.tasks.length;
  $('saved').textContent = fmt(s.saved < 0n ? 0n : s.saved);
  $('saved').classList.toggle('long', $('saved').textContent.length > 9);
$('saved').setAttribute('aria-label', `${fmt(s.saved)} ${unitTxt()} saved`);
  $('saved-sub').textContent = S.tick === 0 ? 'Press play to stream the run.' : `Same ${S.tick} tasks, ${unitTxt()}: ${fmt(s.ungovDemand)} without the governor, ${fmt(s.governedSpent)} with it.`;
  const kp = (k, v, sub) => h('div', { class: 'kpi' }, h('span', { class: 'k' }, k), h('span', { class: 'v mono' }, v), h('span', { class: 'kd' }, sub));
  fill($('kpis'),
    kp('Overspend avoided', fmt(s.overspend), s.overspend > 0n ? 'would have been past the budget' : 'within budget so far'),
    kp('Tasks completed', `${s.completed}`, `vs ${s.ungovCompleted} without${s.ungovStoppedAt ? `, hard stop at task ${s.ungovStoppedAt}` : ''}`),
    kp('Downgraded', `${s.pctDowngradedNum.toFixed(1)}%`, `${s.downgraded} of ${s.completed || 0} tasks ran on a cheaper model`));
  const maxV = [P.budget, s.ungovDemand, s.governedSpent].reduce((a, b) => (a > b ? a : b)) || 1n;
  const bar = (cls, v, label, note) => h('div', { class: 'cbar ' + cls },
    h('div', { class: 'ctop' }, h('span', { class: 'cl' }, label), mono(fmt(v))),
    h('div', { class: 'track', role: 'img', 'aria-label': `${label}: ${fmt(v)} of budget ${fmt(P.budget)}` },
      h('i', { class: 'fillb', style: `width:${pctNum(v > P.budget ? P.budget : v, maxV)}%` }),
      v > P.budget ? h('i', { class: 'over', style: `left:${pctNum(P.budget, maxV)}%;width:${pctNum(v - P.budget, maxV)}%` }) : null,
      h('i', { class: 'bmark', style: `left:${pctNum(P.budget, maxV)}%`, title: 'Budget' })),
    h('p', { class: 'cn' }, note));
  const over = s.ungovDemand > P.budget;
  fill($('cmp'),
    h('h2', null, 'Same run, two ways'),
    h('div', { class: 'two' },
      h('div', { class: 'side bad' },
        h('h3', null, h('span', { class: 'ico', 'aria-hidden': 'true' }, '\u2715'), ' Without the governor'),
        bar('d', s.ungovDemand, 'Demand', over ? `OVER BUDGET by ${fmt(s.overspend)} (${pctText(s.ungovDemand - P.budget, P.budget)}%)` : 'Within budget so far'),
        h('p', { class: 'line' }, s.ungovStoppedAt ? `Hard stop at task ${s.ungovStoppedAt}. ${s.ungovCompleted} tasks done, the rest never run.` : `${s.ungovCompleted} tasks done.`)),
      h('div', { class: 'side good' },
        h('h3', null, h('span', { class: 'ico', 'aria-hidden': 'true' }, '\u2713'), ' With Agent Meter'),
        bar('g', s.governedSpent, 'Spend', `${pctText(s.governedSpent, P.budget)}% of the budget. Reserve ${fmt(S.reserve)} untouched.`),
        h('p', { class: 'line' }, `${s.completed} tasks done${s.deferred ? `, ${s.deferred} deferred` : ', none dropped'}. ${s.downgraded} downgraded instead of stopping.`))));
}

function renderMeters(P, f) {
  const capHit = new Set();
  const out = {}, inb = {};
  for (let i = 1; i <= S.tick; i++) {
    const fr = S.frames[i];
    for (const e of fr.events) if (e.level === 'cap') capHit.add(e.pool);
    const d = fr.decision;
    if (d.kind === 'downgrade') { out[d.pool] = (out[d.pool] ?? 0) + 1; inb[d.ranOn] = (inb[d.ranOn] ?? 0) + 1; }
  }
  const byId = new Map(P.pools.map((p) => [p.id, p]));
  fill($('meters'), P.pools.map((p, i) => {
    const spent = f.spent[p.id], share = S.shares[p.id], cap = p.cap;
    const limit = cap ?? share;
    const barMax = [share, cap ?? 0n, spent, 1n].reduce((a, b) => (a > b ? a : b));
    const room = f.result.sinks[`room:${p.id}`] ?? 0n;
    const used = limit > 0n ? Number((spent * 1000n) / limit) / 10 : 0;
    const spilling = capHit.has(p.id);
    const state = spilling ? ['spill', '\u21E3', `SPILLING to ${P.models[byId.get(p.spillTo ?? P.slackTo).model].label}`] : used >= 80 ? ['near', '\u25B2', 'NEAR LIMIT'] : ['ok', '\u25CF', 'OK'];
    return h('article', { class: `mt ${state[0]}`, style: `--c:var(--p${i % 8})`, 'aria-label': `${p.label}, ${state[2]}` },
      h('div', { class: 'mt-h' }, h('span', { class: 'badge', 'aria-hidden': 'true' }, p.label[0]), h('strong', null, p.label), h('span', { class: 'mdl' }, P.models[p.model].label), h('span', { class: 'st' }, h('span', { 'aria-hidden': 'true' }, state[1] + ' '), state[2])),
      h('div', { class: 'track', role: 'img', 'aria-label': `${p.label} spent ${fmt(spent)} of ${cap === null ? 'share' : 'cap'} ${fmt(limit)}` },
        h('i', { class: 'fillb', style: `width:${pctNum(spent, barMax)}%` }),
        h('i', { class: 'bmark share', style: `left:${pctNum(share, barMax)}%`, title: `Share ${fmt(share)}` }),
        cap !== null ? h('i', { class: 'bmark capm', style: `left:${pctNum(cap, barMax)}%`, title: `Hard cap ${fmt(cap)}` }) : null),
      h('div', { class: 'mt-n mono' }, h('span', null, `${fmt(spent)} spent`), h('span', null, cap === null ? `share ${fmt(share)}` : `cap ${fmt(cap)}`)),
      h('div', { class: 'mt-s' }, h('span', null, `headroom ${fmt(room)}`), h('span', null, [out[p.id] ? `${out[p.id]} out` : '', inb[p.id] ? `${inb[p.id]} in` : ''].filter(Boolean).join(' / ') || 'no spill')));
  }));
}

function renderProof(P, f) {
  const pr = f.proof;
  const el = $('proof');
  el.className = 'proof ' + (pr.ok ? 'okp' : 'badp');
  fill(el,
    h('span', { class: 'pb' }, pr.ok ? '\u2713 EXACT' : '\u2715 BROKEN'),
    h('span', { class: 'mono pf' }, `tick ${f.tick}: sum(pools) ${fmtMicro(pr.pools)} + unallocated ${fmtMicro(pr.unallocated)} = budget ${fmtMicro(pr.budget)} micro-credits`));
}

let flowW = 0;
function renderFlowView(P, f) {
  const box = $('flow');
  const w = Math.max(300, Math.floor(box.clientWidth || 700));
  flowW = w;
  const graph = buildGraph(P, f.spent);
  const { svg, table } = renderFlow(graph, f.result, { width: w, height: w < 520 ? 460 : 440, poolIds: P.pools.map((p) => p.id), fmt });
  box.innerHTML = S.view === 'tab' ? `<div class="tablewrap">${table}</div>` : svg;
}

function renderLog() {
  const all = S.frames.slice(1, S.tick + 1).flatMap((x) => x.events).filter((e) => S.logAll || e.level !== 'info').reverse().slice(0, 120);
  const ic = { cap: '\u21E3', down: '\u2193', warn: '\u25B2', err: '\u2715', done: '\u2713', info: '\u00B7' };
  const byId = new Map(S.policy.pools.map((p, i) => [p.id, i]));
  fill($('log'), all.length ? all.map((e) => h('li', { class: `ev ${e.level}`, style: e.pool && byId.has(e.pool) ? `--c:var(--p${byId.get(e.pool) % 8})` : null }, h('span', { class: 'tn mono' }, 'T' + String(e.tick).padStart(3, '0')), h('span', { class: 'ei', 'aria-hidden': 'true' }, ic[e.level]), h('span', { class: 'et' }, e.text))) : h('li', { class: 'ev empty' }, 'Nothing yet. Events appear as pools fill up.'));
}

// ---------- exports ----------
function download(name, text, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
const say = (t) => { $('x-msg').textContent = t; };
function bindExports() {
  const slug = () => (S.policy?.name ?? 'policy').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  $('x-route').onclick = () => { if (!S.policy) return say('Fix the policy errors first.'); download(`routing-policy-${slug()}.json`, routingText(S.policy) + '\n', 'application/json'); say('Downloaded the routing policy.'); };
  $('x-copy').onclick = async () => {
    if (!S.policy) return say('Fix the policy errors first.');
    try { await navigator.clipboard.writeText(routingText(S.policy)); say('Copied the routing policy.'); }
    catch { const pre = $('route-pre'); pre.closest('details').open = true; const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); say('Clipboard is blocked here. The text is selected, press Ctrl+C.'); }
  };
  $('x-csv').onclick = () => { if (!S.policy) return say('Fix the policy errors first.'); download(`run-${slug()}-${S.seed}.csv`, runCsv(S.policy, S.frames, S.ungov), 'text/csv'); say('Downloaded the run as CSV.'); };
  $('x-pol').onclick = () => { download(`policy-${slug()}.json`, JSON.stringify(S.obj, null, 2) + '\n', 'application/json'); say('Downloaded the editable policy.'); };
}
function renderRoutePreview() { $('route-pre').textContent = S.policy ? routingText(S.policy) : 'Fix the policy errors to see the routing policy.'; }

// ---------- editor ----------
const ed = mountEditor($('editor'), {
  get: () => S.obj,
  set: (o, src) => { S.obj = o; save(); recompute(); render(); ed.renderErrors(); if (src !== 'json') ed.refreshJson(); },
  onEdit: (why) => { if (why === 'json-bad') return; onEdit(); ed.refreshJson(); },
  getState: () => ({ errors: S.errors, warnings: S.warnings }),
});

// ---------- wiring ----------
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $('theme').textContent = S.theme === 'dark' ? 'Light' : 'Dark';
  $('theme').setAttribute('aria-label', `Switch to ${S.theme === 'dark' ? 'light' : 'dark'} theme`);
}
function wire() {
  $('play').onclick = () => setPlaying(!S.playing);
  $('step').onclick = () => { setPlaying(false); goto(S.tick + 1); };
  $('back').onclick = () => { setPlaying(false); goto(S.tick - 1); };
  $('reset').onclick = () => { setPlaying(false); goto(0); };
  $('scrub').oninput = (e) => { goto(Number(/** @type {HTMLInputElement} */ (e.target).value)); };
  $('speed').onchange = (e) => { S.delay = Number(/** @type {HTMLSelectElement} */ (e.target).value); };
  const seedEl = /** @type {HTMLInputElement} */ ($('seed'));
  seedEl.onchange = () => { S.seed = seedEl.value.trim() || 'kiroween'; seedEl.value = S.seed; save(); recompute(); render(); };
  $('dice').onclick = () => { seedEl.value = Math.random().toString(36).slice(2, 7); seedEl.onchange(null); };
  $('theme').onclick = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); render(); };
  $('units').onclick = () => { S.units = S.units === 'micro' ? 'credits' : 'micro'; $('units').setAttribute('aria-pressed', String(S.units === 'micro')); save(); render(); };
  $('v-dia').onclick = () => setView('dia'); $('v-tab').onclick = () => setView('tab');
  /** @type {HTMLInputElement} */ ($('logall')).onchange = (e) => { S.logAll = /** @type {HTMLInputElement} */ (e.target).checked; renderLog(); };
  $('chart').addEventListener('click', (e) => { const svg = $('chart').querySelector('svg'); if (svg) { setPlaying(false); goto(tickFromX(svg, e.clientX, S.tasks.length)); } });
  document.addEventListener('keydown', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' && t.tagName !== 'BUTTON' && t.tagName !== 'SUMMARY') { e.preventDefault(); setPlaying(!S.playing); }
    else if (e.key === 'ArrowRight') { setPlaying(false); goto(S.tick + 1); }
    else if (e.key === 'ArrowLeft') { setPlaying(false); goto(S.tick - 1); }
  });
  let rt = 0;
  new ResizeObserver(() => { const w = Math.floor($('flow').clientWidth); if (S.policy && Math.abs(w - flowW) > 8) { clearTimeout(rt); rt = setTimeout(() => renderFlowView(S.policy, S.frames[S.tick]), 80); } }).observe($('flow'));
}
function setView(v) { S.view = v; $('v-dia').setAttribute('aria-pressed', String(v === 'dia')); $('v-tab').setAttribute('aria-pressed', String(v === 'tab')); if (S.policy) renderFlowView(S.policy, S.frames[S.tick]); }

function boot() {
  load();
  if (q.get('theme')) S.theme = q.get('theme') === 'light' ? 'light' : 'dark';
  if (q.get('preset') && PRESETS.some((p) => p.id === q.get('preset'))) S.obj = presetPolicy(q.get('preset'));
  if (q.get('seed')) S.seed = q.get('seed');
  if (q.get('units') === 'micro') S.units = 'micro';
  S.delay = Number(q.get('delay')) || S.delay;
  /** @type {HTMLSelectElement} */ ($('speed')).value = [...$('speed').querySelectorAll('option')].some((o) => /** @type {HTMLOptionElement} */ (o).value === String(S.delay)) ? String(S.delay) : '60';
  /** @type {HTMLInputElement} */ ($('seed')).value = S.seed;
  $('units').setAttribute('aria-pressed', String(S.units === 'micro'));
  applyTheme(); wire(); bindExports();
  recompute();
  S.tick = Math.min(Number(q.get('tick')) || 0, S.tasks.length);
  if (q.get('view') === 'table') setView('tab');
  ed.renderAll(); render();
  if (q.get('play') === '1') setPlaying(true);
  window.__meter = S; // for the smoke test
}
boot();
