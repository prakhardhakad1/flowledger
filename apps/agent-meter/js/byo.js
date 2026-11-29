// Bring your own run: paste, drop or load a usage log, replay it on Mission Control, show the before/after.
import { $, toast } from '../../../shared/ui.js';
import { h, fill } from './ui/dom.js';
import { S, save, fmt } from './common.js';
import { parsePolicy } from './policy.js';
import { parseLog, buildTasks, mapAgents, pricedDemand, suggestBudget, serializeTasks, verdict, MAX_BYTES } from './logimport.js';
import { parseCredits, creditsText } from './units.js';

const SAMPLES = {
  s1: { key: 'kiro-crew', file: '../samples/kiro-crew-build-session.csv', name: 'Kiro Crew build session' },
  s2: { key: 'coding-day', file: '../samples/coding-agent-day.json', name: 'Coding agent day' },
};
const HOW = { name: 'by name', keyword: 'by keyword', fallback: 'no match, slack pool' };
let logName = 'Pasted log', onChange = () => {};

function preview(text) {
  const pr = parsePolicy(S.obj);
  const res = parseLog(text);
  const kids = [];
  $('#byo-go').disabled = !res.rows.length || !pr.policy;
  if (!pr.policy) { fill($('#byo-prev'), h('p', { class: 'err' }, 'The saved policy has errors. Fix it in the Policy Studio first.')); return res; }
  if (res.rows.length) {
    const map = mapAgents(res.rows.map((r) => r.agent), pr.policy);
    const per = new Map();
    for (const r of res.rows) { const e = per.get(r.agent) ?? { n: 0, tok: 0n }; e.n++; e.tok += r.inTokens + r.outTokens; per.set(r.agent, e); }
    const label = new Map(pr.policy.pools.map((p) => [p.id, p.label]));
    kids.push(h('p', null, h('b', null, `${res.rows.length} rows read`), res.errors.length ? `, ${res.errors.length} skipped` : '', res.dropped ? `, ${res.dropped} past the 400-row limit ignored` : '', '. Agents go to pools by the current policy:'));
    kids.push(h('div', { class: 'table-wrap' }, h('table', { class: 'dtable' },
      h('thead', null, h('tr', null, ['Agent', 'Pool', 'Matched', 'Rows', 'Tokens'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, [...per].map(([a, e]) => h('tr', null, h('td', null, a), h('td', null, label.get(map.get(a).poolId)), h('td', null, HOW[map.get(a).how]), h('td', { class: 'num' }, String(e.n)), h('td', { class: 'num' }, e.tok.toLocaleString('en-US'))))))));
  }
  if (res.errors.length) {
    const shown = res.errors.slice(0, 20);
    kids.push(h('p', { class: 'err', style: 'margin-top:var(--s3)' }, `${res.errors.length} problem${res.errors.length > 1 ? 's' : ''}, never a crash. These ${res.format === 'json' ? 'items' : 'lines'} are skipped:`));
    kids.push(h('ul', { class: 'byo-errs' }, shown.map((e) => h('li', null, h('b', null, `${res.format === 'json' ? 'Item' : 'Line'} ${e.line}: `), e.message)), res.errors.length > 20 ? h('li', null, `...and ${res.errors.length - 20} more`) : null));
  }
  fill($('#byo-prev'), kids);
  return res;
}

/** Parse, build tasks, switch Mission Control to the imported run. */
function replay(text, name) {
  const pr = parsePolicy(S.obj);
  if (!pr.policy) return toast('Fix the policy first', 'bad');
  const res = preview(text);
  if (!res.rows.length) { $('#byo-d').open = true; return toast('No usable rows in that log', 'bad'); }
  const tasks = buildTasks(res.rows, pr.policy);
  const typed = $('#byo-budget').value.trim();
  const b = typed ? parseCredits(typed) : suggestBudget(pricedDemand(tasks, pr.policy));
  if (b === null || b <= 0n) { $('#byo-d').open = true; return toast('Budget must be a positive amount of credits, like 12.50', 'bad'); }
  S.imp = { name, budget: String(b), tasks: serializeTasks(tasks) };
  save();
  onChange(true);
  toast(`Replaying ${tasks.length} tasks from ${name}`);
}

async function loadSample(s) {
  try {
    const r = await fetch(new URL(s.file, import.meta.url));
    if (!r.ok) throw new Error(String(r.status));
    const text = await r.text();
    $('#byo-text').value = text; logName = s.name; $('#byo-budget').value = '';
    replay(text, s.name);
  } catch (e) { toast('Could not load the sample: ' + e.message, 'bad'); }
}

async function readFile(file) {
  if (!file) return;
  if (file.size > MAX_BYTES) return toast('That file is over 2 MB', 'bad');
  const text = await file.text();
  $('#byo-text').value = text; logName = file.name.slice(0, 40); $('#byo-d').open = true;
  preview(text);
}

/** Wire the card. onChange(fromImport) re-runs Mission Control. */
export function initByo(cb) {
  onChange = cb;
  $('#byo-s1').onclick = () => loadSample(SAMPLES.s1);
  $('#byo-s2').onclick = () => loadSample(SAMPLES.s2);
  $('#byo-go').onclick = () => replay($('#byo-text').value, logName);
  $('#byo-off').onclick = () => { S.imp = null; save(); onChange(false); toast('Back to the seeded demo'); };
  $('#byo-pick').onclick = () => $('#byo-file').click();
  $('#byo-file').onchange = (e) => { readFile(e.target.files[0]); e.target.value = ''; };
  let tm = 0;
  $('#byo-text').oninput = (e) => { logName = 'Pasted log'; clearTimeout(tm); tm = setTimeout(() => preview(e.target.value), 250); };
  const card = $('#byo');
  for (const ev of ['dragenter', 'dragover']) card.addEventListener(ev, (e) => { e.preventDefault(); card.classList.add('drop'); });
  for (const ev of ['dragleave', 'drop']) card.addEventListener(ev, () => card.classList.remove('drop'));
  card.addEventListener('drop', (e) => { e.preventDefault(); readFile(e.dataTransfer?.files?.[0]); });
  const q = new URLSearchParams(location.search);
  if (S.imp) logName = S.imp.name;
  if (q.get('import') === '1') $('#byo-d').open = true;
  const s = Object.values(SAMPLES).find((x) => x.key === q.get('sample'));
  if (s) loadSample(s);
}

/** Show or clear the before/after line. M is Mission Control's model(). */
export function showVerdict(M) {
  const on = !!S.imp && M.ok;
  $('#byo-off').hidden = !S.imp;
  $('#byo').classList.toggle('on', on);
  if (S.imp) $('#byo-budget').value = creditsText(BigInt(S.imp.budget));
  if (!on) return fill($('#byo-verdict'), S.imp ? 'The saved policy has errors, so the log cannot replay.' : 'Mission Control is running the seeded demo. Load a log to replay a real run.');
  const lab = new Map(M.P.pools.map((p) => [p.id, p.label]));
  const v = verdict({ frames: M.frames, sum: M.sum(M.N), N: M.N, fmt, poolLabel: (id) => lab.get(id) ?? id });
  fill($('#byo-verdict'),
    h('b', { class: 'v-name' }, S.imp.name + ': '),
    h('span', { class: 'v-bad' }, v.before), ' ', v.capNote ? h('span', null, v.capNote + ' ') : null,
    h('span', { class: 'v-good' }, v.after),
    h('span', { class: 'hint v-sub' }, ` Budget ${fmt(M.P.budget)}. Priced on this policy's models: ${fmt(M.sum(M.N).ungovDemand)} credits without the governor.`));
}
