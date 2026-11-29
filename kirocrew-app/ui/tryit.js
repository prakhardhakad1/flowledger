// First-load "Try this" hint: one line, dismissed for good (localStorage fl2:try:<key>). Same file lives in each app, shared/ stays frozen.
/** @param {{key:string, text:string, linkText?:string, href?:string, before:string}} o */
export function tryThis({ key, text, linkText, href, before }) {
  const k = 'fl2:try:' + key;
  try { if (localStorage.getItem(k)) return; } catch { /* no storage: show every time */ }
  const at = document.querySelector(before);
  if (!at) return;
  const box = document.createElement('aside');
  box.className = 'card try-this';
  box.setAttribute('aria-label', 'Try this');
  box.style.cssText = 'display:flex;align-items:center;gap:var(--s3);flex-wrap:wrap;padding:var(--s3) var(--s4);margin-bottom:var(--s4)';
  const tag = Object.assign(document.createElement('span'), { className: 'pill hot', textContent: 'Try this' });
  const msg = Object.assign(document.createElement('span'), { textContent: text });
  msg.style.flex = '1 1 16rem';
  box.append(tag, msg);
  if (linkText && href) box.append(Object.assign(document.createElement('a'), { className: 'btn btn-sm', href, textContent: linkText }));
  const x = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-ghost btn-sm', textContent: 'Dismiss' });
  x.setAttribute('aria-label', 'Dismiss this hint');
  x.onclick = () => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } const n = box.nextElementSibling ?? box.previousElementSibling; box.remove(); n?.focus?.(); };
  box.append(x);
  at.before(box);
}
