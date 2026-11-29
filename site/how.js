import { parseGraph, allocate } from '../packages/core/src/index.js';
import { mountSankey, fmt, sumProof } from '../shared/sankey-frame.js';
import { $, $$, url, esc } from '../shared/ui.js';
import { reducedMotion } from '../shared/motion.js';

const full = parseGraph(await (await fetch(url('packages/core/examples/freelancer.json'))).text());
const flat = parseGraph({ nodes: full.nodes.map((n) => ({ ...n, cap: undefined, spillTo: undefined })), edges: full.edges.map((e, i) => ({ id: `e${i}`, from: e.from, to: e.to, mode: 'remainder' })) });
const sk = mountSankey($('#story-sankey'), { title: 'Story diagram', format: (v, narrow) => (narrow ? fmt.inrCompact(v) : fmt.inr(v)), caption: 'Flows in this step' });
const trace = $('#story-trace');

const STEPS = [
  () => ({ g: flat, inp: 15000000n, trace: false }),
  () => ({ g: full, inp: 15000000n, trace: false }),
  () => ({ g: full, inp: 10000101n, trace: false }),
  () => ({ g: full, inp: 15000000n, trace: true }),
];
let cur = -1;
function show(i) {
  if (i === cur) return; cur = i;
  const s = STEPS[i]();
  const result = allocate(s.g, { income: s.inp });
  sk.render(s.g, result);
  const p = sumProof(result);
  $('#story-sum').lastElementChild.textContent = p.ok ? `exact ${fmt.inr(p.lhs)}` : 'MISMATCH';
  $('#step-pill').textContent = `Step ${i + 1} of 4`;
  trace.hidden = !s.trace;
  if (s.trace) trace.innerHTML = result.trace.slice(0, 7).map((t) => `<li><span class="mono n">${t.n}</span><span>${esc(t.why)}</span></li>`).join('');
  $$('#steps li').forEach((li, k) => { li.classList.toggle('active', k === i); li.classList.toggle('done', k < i); });
}
show(0);
if ('IntersectionObserver' in window && !reducedMotion()) {
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) show(Number(e.target.dataset.step)); }, { rootMargin: '-45% 0px -45% 0px' });
  $$('#steps li').forEach((li) => io.observe(li));
} else {
  // no scroll magic: clicking a step shows it
  $$('#steps li').forEach((li) => { li.tabIndex = 0; li.addEventListener('click', () => show(Number(li.dataset.step))); li.addEventListener('keydown', (e) => { if (e.key === 'Enter') show(Number(li.dataset.step)); }); });
}
