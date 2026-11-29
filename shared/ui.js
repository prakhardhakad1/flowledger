// Small UI helpers shared by every page. No dependencies.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Base URL of the repo root, from this module's own URL. Works at any page depth and under /flowledger/. */
export const BASE = new URL('../', import.meta.url);
export const url = (rel) => new URL(rel, BASE).href;

const THEME_KEY = 'fl2:theme';
export function getTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode */ }
  document.dispatchEvent(new CustomEvent('fl:theme', { detail: t }));
}
export function initTheme() {
  if (/[?&]still=1/.test(location.search)) document.documentElement.classList.add('still');
  try { const t = localStorage.getItem(THEME_KEY); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch { /* ignore */ }
}

/** Show a toast. kind: '' | 'bad'. Announced politely to screen readers. */
export function toast(msg, kind = '', ms = 2600) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg; box.append(t);
  setTimeout(() => t.remove(), ms);
}

export async function copyText(text, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast(label); } catch { toast('Copy failed', 'bad'); }
    ta.remove();
  }
}

/** Add a Copy button to every .code block that does not have one. */
export function codeBlocks(root = document) {
  for (const c of $$('.code', root)) {
    if ($('.copy', c)) continue;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-ghost btn-sm copy'; b.textContent = 'Copy';
    b.setAttribute('aria-label', 'Copy code');
    b.addEventListener('click', () => copyText($('pre', c).textContent));
    c.append(b);
  }
}

/** Accessible tabs. Markup: .tabs > [role=tab][aria-controls=id], panels [role=tabpanel]#id. Arrow keys move. */
export function tabs(root) {
  const list = $$('[role="tab"]', root);
  const select = (tab, focus) => {
    for (const t of list) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      const p = document.getElementById(t.getAttribute('aria-controls')); if (p) p.hidden = !on;
    }
    if (focus) tab.focus();
    tab.dispatchEvent(new CustomEvent('fl:tab', { bubbles: true }));
  };
  list.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); select(list[(i + d + list.length) % list.length], true); }
      if (e.key === 'Home') { e.preventDefault(); select(list[0], true); }
      if (e.key === 'End') { e.preventDefault(); select(list.at(-1), true); }
    });
  });
  select(list.find((t) => t.getAttribute('aria-selected') === 'true') ?? list[0]);
}

/** Keep a range input's filled track in sync (sets --fill). */
export function rangeFill(input) {
  const f = () => input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min || 1)) * 100}%`);
  input.addEventListener('input', f); f();
}

export const raf = (fn) => { let q = 0; return (...a) => { cancelAnimationFrame(q); q = requestAnimationFrame(() => fn(...a)); }; };

/** Make a table sortable by clicking its header. */
export function sortable(table) {
  const heads = $$('thead th', table);
  heads.forEach((th, i) => {
    th.setAttribute('aria-sort', 'none'); th.tabIndex = 0;
    const go = () => {
      const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
      heads.forEach((h) => h.setAttribute('aria-sort', 'none')); th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
      const body = $('tbody', table); const rows = $$('tr', body);
      const val = (r) => { const t = r.children[i].textContent.trim(); const n = parseFloat(t.replace(/[^0-9.-]/g, '')); return Number.isNaN(n) ? t : n; };
      rows.sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; }).forEach((r) => body.append(r));
    };
    th.addEventListener('click', go); th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
}
