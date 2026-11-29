// Motion helpers. Every effect has a reduced-motion fallback that shows the final state at once.
export const reducedMotion = () => (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) || /[?&]still=1/.test(location.search);

/** Fade/rise elements with class .reveal when they scroll into view. Staggers by --i. */
export function reveal(root = document) {
  const els = [...root.querySelectorAll('.reveal:not(.in)')];
  if (!els.length) return;
  if (reducedMotion() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  els.forEach((e) => io.observe(e));
}

/**
 * Count an element's text up to `to`. The last frame always writes the exact final text.
 * @param {HTMLElement} el @param {number} to
 * @param {{duration?:number, format?:(n:number)=>string}} [o]
 */
export function countUp(el, to, { duration = 1400, format = (n) => String(Math.round(n)) } = {}) {
  const fin = format(to);
  if (reducedMotion() || duration <= 0) { el.textContent = fin; return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / duration);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = p >= 1 ? fin : format(to * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Start every [data-count] counter when it becomes visible. data-count="100" data-suffix="+" */
export function counters(root = document) {
  const els = [...root.querySelectorAll('[data-count]')];
  const go = (el) => { const to = Number(el.dataset.count); const suf = el.dataset.suffix ?? ''; countUp(el, to, { format: (n) => Math.round(n).toLocaleString('en-US') + suf }); };
  if (reducedMotion() || !('IntersectionObserver' in window)) { els.forEach((el) => { el.textContent = Number(el.dataset.count).toLocaleString('en-US') + (el.dataset.suffix ?? ''); }); return; }
  const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { go(x.target); io.unobserve(x.target); } }), { threshold: 0.4 });
  els.forEach((el) => io.observe(el));
}

/** Brief highlight when a value changes. */
export function tick(el) { if (reducedMotion()) return; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
