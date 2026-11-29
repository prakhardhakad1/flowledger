// Sankey frame: wraps the frozen core layout + SVG renderer, adds flowing sparks, a table alternative and resize handling.
// Core is imported by relative path from this module, so it resolves from any page depth.
import { layoutSankey, renderSankeySvg, renderSankeyTable, PALETTE, formatINR, formatCredits } from '../packages/core/src/index.js';
import { raf } from './ui.js';

export const fmt = {
  inr: (v) => formatINR(v),
  inrCompact: (v) => { const r = Number(v) / 100; return r >= 1e7 ? `₹${(r / 1e7).toFixed(2)}Cr` : r >= 1e5 ? `₹${(r / 1e5).toFixed(2)}L` : r >= 1e3 ? `₹${(r / 1e3).toFixed(1)}k` : `₹${r.toFixed(0)}`; },
  credits: (v) => formatCredits(v),
  raw: (v) => v.toString(),
};

/** Exact-sum proof for a result: sum(sinks) + unallocated === total. Returns BigInt parts. */
export function sumProof(result) {
  const sinks = Object.values(result.sinks).reduce((a, b) => a + b, 0n);
  const lhs = sinks + result.unallocated;
  return { ok: lhs === result.total, lhs, total: result.total, sinks, unallocated: result.unallocated };
}

/**
 * @param {HTMLElement} host element that becomes .sankey-frame
 * @param {{title?:string, format?:(v:bigint, narrow:boolean)=>string, height?:number, table?:boolean, caption?:string}} [opts]
 * @returns {{render:(graph:any,result:any)=>void, layout:()=>any}}
 */
export function mountSankey(host, opts = {}) {
  const { title = 'Money flow', format = (v) => fmt.raw(v), table = true, caption = 'Money flows, same numbers as the diagram' } = opts;
  host.classList.add('sankey-frame');
  host.innerHTML = '<div class="sk"></div>' + (table ? '<details><summary>Show as table</summary><div class="table-wrap alt"></div></details>' : '');
  const sk = host.querySelector('.sk'), alt = host.querySelector('.alt');
  let last = null, lastLayout = null;
  const draw = () => {
    if (!last) return;
    const w = Math.max(300, Math.min(1000, Math.round(host.clientWidth - 24)));
    const narrow = w < 560;
    const height = opts.height ?? (narrow ? 560 : 440);
    const f = (v) => format(v, narrow);
    const layout = layoutSankey(last.graph, last.result, { width: w, height, nodePad: narrow ? 20 : 16 });
    lastLayout = layout;
    if (!layout.links.length) { sk.innerHTML = '<p class="sk-empty">Nothing flows yet. Add an amount to a source.</p>'; if (alt) alt.innerHTML = ''; return; }
    const pal = layout.nodes.map((n, i) => opts.colorOf?.(n.id) ?? (n.id === '__unallocated' ? '#7A7A7A' : PALETTE[i % PALETTE.length]));
    sk.innerHTML = renderSankeySvg(layout, { title, format: f, palette: pal, font: `${narrow ? 11 : 12}px system-ui, sans-serif` });
    const links = sk.querySelector('.links');
    const col = new Map(layout.nodes.map((n, i) => [n.id, pal[i]]));
    [...links.children].forEach((p, i) => p.setAttribute('stroke', col.get(layout.links[i].to)));
    for (const p of [...links.children]) {
      if (p.hasAttribute('stroke-dasharray')) continue;
      const s = p.cloneNode(false); s.setAttribute('class', 'spark'); s.setAttribute('aria-hidden', 'true'); links.append(s);
    }
    if (alt) alt.innerHTML = renderSankeyTable(layout, { caption, format: (v) => format(v, false) });
    { // labels go on top of every node; a label that hits another node or label loses its amount, then hides (the table keeps every number)
      const nodes = sk.querySelector('.nodes'), svg = nodes.ownerSVGElement;
      const texts = [...nodes.querySelectorAll('text')];
      const rects = texts.map((t) => ({ t, r: t.parentNode.querySelector('rect') }));
      const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      const box = (e) => { const b = e.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
      const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g'); layer.setAttribute('class', 'labels'); svg.append(layer);
      texts.forEach((t) => layer.append(t));
      const seen = [], ordered = texts.slice().sort((a, b) => (a.getAttribute('text-anchor') === 'end' ? 0 : 1) - (b.getAttribute('text-anchor') === 'end' ? 0 : 1));
      const clash = (t) => { const r = box(t); return rects.some((o) => o.t !== t && hit(r, box(o.r))) || seen.some((s) => hit(r, s)); };
      for (const t of ordered) {
        if (clash(t)) { const full = t.textContent, cut = full.search(/\s\S*[\d₹]\S*$/); if (cut > 0) t.textContent = full.slice(0, cut); }
        if (clash(t)) t.style.display = 'none'; else seen.push(box(t));
      }
    }
  };
  const redraw = raf(draw);
  if ('ResizeObserver' in window) { let w0 = 0; new ResizeObserver(() => { const w = host.clientWidth; if (Math.abs(w - w0) > 4) { w0 = w; redraw(); } }).observe(host); }
  return { render(graph, result) { last = { graph, result }; redraw(); }, renderNow(graph, result) { last = { graph, result }; draw(); }, layout: () => lastLayout };
}
