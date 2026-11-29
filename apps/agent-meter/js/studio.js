// Policy Studio: the editor from ui/editor.js, a live replay strip and a budget Sankey.
import { $, toast, copyText } from '../../../shared/ui.js';
import { mountSankey } from '../../../shared/sankey-frame.js';
import { buildGraph } from './policy.js';
import { pctNum } from './units.js';
import { mountEditor } from './ui/editor.js';
import { h, fill } from './ui/dom.js';
// Editing the policy ends an imported-log replay, so the edit is what you see.
const dropImp = () => { if (S.imp) { S.imp = null; toast('Back to the seeded demo, because you edited the policy'); } };
import { S, save, fmt, model, addRun, download, slug, poolColor } from './common.js';

const baseline = model();
const baseObj = JSON.stringify(S.obj);
let M = baseline, timer = 0;
const sk = mountSankey($('#flow'), { title: 'Budget to pools', format: (v) => fmt(v), caption: 'How the run budget is divided' });
const say = (t) => { $('#x-msg').textContent = t; };

function delta(now, was, goodWhen, fmtD) {
  if (!was || now === was) return h('span', { class: 'd' }, 'same as opened');
  const up = now > was;
  return h('span', { class: 'd ' + ((up === (goodWhen === 'up')) ? 'up' : 'dn') }, (up ? '+' : '-') + fmtD(up ? now - was : was - now) + ' vs opened');
}

function strip() {
  if (!M.ok) { fill($('#strip'), h('div', { style: 'grid-column:1/-1' }, h('b', { class: 'err' }, 'The policy has errors, so there is nothing to replay.'), h('span', null, M.errors[0].message))); return; }
  const s = M.sum(M.N), b = baseline.ok ? baseline.sum(baseline.N) : null;
  const cell = (big, lab, d) => h('div', null, h('b', null, big), h('span', null, lab), d);
  fill($('#strip'),
    cell(fmt(s.saved < 0n ? 0n : s.saved), 'credits saved', delta(s.saved, b?.saved, 'up', fmt)),
    cell(String(s.completed), `tasks done of ${M.N}`, delta(BigInt(s.completed), b && BigInt(b.completed), 'up', String)),
    cell(`${s.pctDowngradedNum.toFixed(1)}%`, 'downgraded', delta(BigInt(Math.round(s.pctDowngradedNum * 10)), b && BigInt(Math.round(b.pctDowngradedNum * 10)), 'down', (x) => (Number(x) / 10).toFixed(1) + '%')),
    cell(String(s.deferred), 'tasks deferred', delta(BigInt(s.deferred), b && BigInt(b.deferred), 'down', String)));
}

function shares() {
  if (!M.ok) return fill($('#shares'), h('p', { class: 'muted' }, 'Fix the errors to see shares.'));
  const max = Object.values(M.shares).reduce((a, b) => (a > b ? a : b), 1n);
  fill($('#shares'), M.P.pools.map((p, i) => h('div', { class: 'pb-row', style: '--c:' + poolColor(i) }, h('span', null, p.label),
    h('div', { class: 'track', role: 'img', 'aria-label': `${p.label} share ${fmt(M.shares[p.id])}` }, h('i', { class: 'fillb', style: `width:${pctNum(M.shares[p.id], max)}%;background:var(--c)` })),
    h('span', { class: 'num' }, `${fmt(M.shares[p.id])}${p.cap !== null ? ` / cap ${fmt(p.cap)}` : ''}`))));
}

function refresh() {
  M = model(); strip(); shares();
  if (M.ok) { const f = M.frames[0]; sk.render(buildGraph(M.P, f.spent), f.result); }
}
const ed = mountEditor($('#editor'), {
  get: () => S.obj,
  set: (o, src) => { S.obj = o; dropImp(); save(); refresh(); ed.renderErrors(); if (src !== 'json') ed.refreshJson(); },
  onEdit: (why) => { if (why === 'json-bad') return; save(); clearTimeout(timer); timer = setTimeout(() => { refresh(); ed.renderErrors(); }, 120); ed.refreshJson(); },
  getState: () => ({ errors: M.errors, warnings: M.warnings }),
});
refresh(); ed.renderErrors();

const text = () => JSON.stringify(S.obj, null, 2) + '\n';
$('#x-json').onclick = () => { download(`policy-${slug(S.obj?.name)}.json`, 'application/json', text()); say('Downloaded the policy.'); };
$('#x-copy').onclick = () => copyText(text(), 'Policy JSON copied');
$('#x-revert').onclick = () => { S.obj = JSON.parse(baseObj); save(); refresh(); ed.renderAll(); say('Back to the policy you opened.'); };
$('#x-file').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (file.size > 200000) return say('That file is too big for a policy (limit 200 KB).');
  try { const o = JSON.parse(await file.text()); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not an object'); S.obj = o; dropImp(); save(); refresh(); ed.renderAll(); say(M.ok ? `Imported "${file.name}".` : `Imported "${file.name}", but it has errors. See below.`); }
  catch (err) { say('Could not read that file: ' + err.message); toast('Import failed', 'bad'); }
};
$('#save-run').onclick = () => { if (!M.ok) return toast('Fix the policy first', 'bad'); addRun(); toast('Saved to history'); };
