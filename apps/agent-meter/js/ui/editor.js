// Policy editor: presets, form tab, JSON tab, live validation messages.
import { h, fill } from './dom.js';
import { PRESETS, presetPolicy } from '../presets.js';
import { parseMicro, parseCredits, creditsText } from '../units.js';
import { KINDS } from '../policy.js';

const credShow = (v) => { const m = parseMicro(v); return m === null ? String(v ?? '') : creditsText(m); };
const credSet = (t) => { const m = parseCredits(t); return m === null ? t : m.toString(); };
const bpsShow = (b) => (Number.isInteger(b) ? String(b / 100) : String(b ?? ''));
const bpsSet = (t) => (/^\d{1,3}(\.\d{1,2})?$/.test(t.trim()) ? Math.round(parseFloat(t) * 100) : t);
const intSet = (t) => (/^\d{1,4}$/.test(String(t).trim()) ? Number(t) : t);

let uid = 0;

/**
 * @param {HTMLElement} root
 * @param {{get:()=>any, set:(o:any)=>void, onEdit:()=>void, getState:()=>{errors:any[],warnings:any[]}}} api
 */
export function mountEditor(root, api) {
  let tab = 'form';
  const errBox = h('div', { class: 'errs', role: 'status', 'aria-live': 'polite' });
  const body = h('div', { class: 'ed-body' });
  const json = h('textarea', { class: 'json mono', spellcheck: 'false', 'aria-label': 'Policy as JSON', rows: 22 });
  const jsonMsg = h('p', { class: 'hint', id: 'json-msg' });

  const presetRow = h('div', { class: 'presets', role: 'group', 'aria-label': 'Presets' },
    PRESETS.map((p) => h('button', { type: 'button', class: 'btn preset', title: p.blurb, 'data-preset': p.id, onclick: () => { api.set(presetPolicy(p.id)); renderAll(); } }, p.title)));

  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Editor view' },
    ['form', 'json'].map((t) => h('button', { type: 'button', role: 'tab', id: 'tab-' + t, 'aria-controls': 'ed-body', 'aria-selected': t === tab ? 'true' : 'false', class: 'tab', 'data-tab': t, onclick: () => { tab = t; renderAll(); } }, t === 'form' ? 'Form' : 'JSON')));

  /** a labelled input bound to get/set */
  function field(label, { get, set, type = 'text', hint = '', path = '', opts = null, wide = false, mono = true }) {
    const id = 'f' + ++uid;
    const inp = opts
      ? h('select', { id, onchange: (e) => { set(e.target.value); api.onEdit(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === get() }, l)))
      : h('input', { id, type, class: mono ? 'mono' : '', value: get(), inputmode: type === 'text' ? 'decimal' : undefined, autocomplete: 'off', 'data-path': path, oninput: (e) => { set(e.target.value); api.onEdit(); } });
    return h('div', { class: 'fld' + (wide ? ' wide' : '') }, h('label', { for: id }, label), inp, hint && h('span', { class: 'hint' }, hint));
  }

  function formView() {
    const o = api.get();
    const pools = Array.isArray(o.pools) ? o.pools : [];
    const slackOpts = pools.map((p) => [p.id, p.label || p.id]);
    const spillOpts = [['', 'No spill (defer at cap)'], ...pools.map((p) => [p.id, p.label || p.id])];
    const modelOpts = Object.entries(o.models ?? {}).map(([id, m]) => [id, m.label || id]);
    return h('div', { class: 'form' },
      h('fieldset', null, h('legend', null, 'Run'),
        h('div', { class: 'grid-f' },
          field('Policy name', { get: () => o.name ?? '', set: (v) => { o.name = v; }, mono: false, wide: true }),
          field('Budget (credits)', { get: () => credShow(o.budget), set: (v) => { o.budget = credSet(v); }, hint: 'micro-credits: x 1,000,000' }),
          field('Reserve (%)', { get: () => bpsShow(o.reserveBps), set: (v) => { o.reserveBps = bpsSet(v); }, hint: 'never spent' }),
          field('Tasks in run', { get: () => String(o.run?.tasks ?? ''), set: (v) => { (o.run ??= {}).tasks = intSet(v); } }),
          field('Load (% of tokens)', { get: () => String(o.run?.load ?? ''), set: (v) => { (o.run ??= {}).load = intSet(v); } }),
          field('Slack pool', { get: () => o.slackTo, set: (v) => { o.slackTo = v; }, opts: slackOpts, hint: 'gets unclaimed budget and is the last resort' }))),
      h('fieldset', null, h('legend', null, 'Model tiers, credits per 1M tokens'),
        h('div', { class: 'models' }, Object.entries(o.models ?? {}).map(([id, m]) => h('div', { class: 'mrow' },
          h('strong', { class: 'mid' }, id),
          field('Label', { get: () => m.label ?? '', set: (v) => { m.label = v; }, mono: false }),
          field('Input', { get: () => credShow(m.inPerM), set: (v) => { m.inPerM = credSet(v); }, path: `models.${id}` }),
          field('Output', { get: () => credShow(m.outPerM), set: (v) => { m.outPerM = credSet(v); }, path: `models.${id}` }))))),
      h('fieldset', null, h('legend', null, 'Pools'),
        h('div', { class: 'pools' }, pools.map((p, i) => h('div', { class: 'prow', style: `--c:var(--p${i % 8})` },
          h('div', { class: 'prow-h' }, h('span', { class: 'badge' }, (p.label || p.id || '?')[0]), h('strong', null, p.label || p.id || 'New pool'),
            h('span', { class: 'sp' }),
            h('button', { type: 'button', class: 'btn sm', 'aria-label': `Move ${p.label} earlier`, disabled: i === 0, onclick: () => { [pools[i - 1], pools[i]] = [pools[i], pools[i - 1]]; api.onEdit(); renderAll(); } }, 'Up'),
            h('button', { type: 'button', class: 'btn sm', 'aria-label': `Move ${p.label} later`, disabled: i === pools.length - 1, onclick: () => { [pools[i + 1], pools[i]] = [pools[i], pools[i + 1]]; api.onEdit(); renderAll(); } }, 'Down'),
            h('button', { type: 'button', class: 'btn sm danger', 'aria-label': `Remove ${p.label}`, onclick: () => { pools.splice(i, 1); api.onEdit(); renderAll(); } }, 'Remove')),
          h('div', { class: 'grid-f' },
            field('Name', { get: () => p.label ?? '', set: (v) => { p.label = v; }, mono: false, path: `pools[${i}]` }),
            field('Id', { get: () => p.id ?? '', set: (v) => { p.id = v; }, path: `pools[${i}].id` }),
            field('Workload', { get: () => p.kind, set: (v) => { p.kind = v; }, opts: KINDS.map((k) => [k, k]) }),
            field('Model', { get: () => p.model, set: (v) => { p.model = v; }, opts: modelOpts }),
            field('Share (%)', { get: () => bpsShow(p.bps), set: (v) => { p.bps = bpsSet(v); }, path: `pools[${i}].bps` }),
            field('Priority', { get: () => String(p.priority ?? ''), set: (v) => { p.priority = intSet(v); }, hint: '0 = served first' }),
            field('Hard cap (credits)', { get: () => (p.cap == null ? '' : credShow(p.cap)), set: (v) => { p.cap = v.trim() === '' ? null : credSet(v); }, hint: 'empty = no cap' }),
            field('At cap, spill to', { get: () => p.spillTo ?? '', set: (v) => { p.spillTo = v || null; }, opts: spillOpts }))))),
        pools.length < 8 && h('button', { type: 'button', class: 'btn', onclick: () => { const n = pools.length + 1; pools.push({ id: `pool${n}`, label: `Pool ${n}`, kind: 'misc', model: Object.keys(o.models ?? { mini: 1 })[0], bps: 0, priority: 3, cap: null, spillTo: null }); api.onEdit(); renderAll(); } }, 'Add pool')));
  }

  function jsonView() {
    return h('div', { class: 'jsonwrap' }, h('label', { for: 'json-ta' }, 'Policy JSON. Amounts are whole micro-credits as text.'), json, jsonMsg);
  }
  json.id = 'json-ta';
  json.setAttribute('aria-describedby', 'json-msg');
  json.addEventListener('input', () => {
    try { const o = JSON.parse(json.value); if (o && typeof o === 'object') api.set(o, 'json'); jsonMsg.textContent = ''; }
    catch (e) { jsonMsg.textContent = 'Not valid JSON yet: ' + e.message; api.onEdit('json-bad'); markStale(); }
  });

  function markStale() {
    errBox.classList.add('stale'); errBox.classList.remove('has-err');
    fill(errBox, h('p', { class: 'stalemsg' }, 'Policy check is out of date: the JSON above is not valid, so the last result no longer applies.'));
  }

  function renderErrors() {
    errBox.classList.remove('stale');
    const { errors, warnings } = api.getState();
    fill(errBox,
      errors.length ? h('ul', { class: 'bad' }, errors.map((e) => h('li', null, h('b', null, 'Error '), e.message, e.path && h('code', null, ' ' + e.path)))) : h('p', { class: 'okmsg' }, 'Policy is valid. The core accepted the graph.'),
      warnings.length ? h('ul', { class: 'warn' }, warnings.map((e) => h('li', null, h('b', null, 'Note '), e.message))) : null);
    errBox.classList.toggle('has-err', errors.length > 0);
  }

  function renderAll() {
    for (const t of tabs.children) t.setAttribute('aria-selected', t.dataset.tab === tab ? 'true' : 'false');
    body.setAttribute('role', 'tabpanel'); body.id = 'ed-body';
    body.setAttribute('aria-labelledby', 'tab-' + tab);
    if (tab === 'json') { json.value = JSON.stringify(api.get(), null, 2); fill(body, jsonView()); } else fill(body, formView());
    renderErrors();
  }
  fill(root, presetRow, tabs, body, errBox);
  renderAll();
  return { renderErrors, refreshJson() { if (tab === 'json' && document.activeElement !== json) json.value = JSON.stringify(api.get(), null, 2); }, renderAll };
}
