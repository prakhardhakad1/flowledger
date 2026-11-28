// Animated Sankey drawn from the core layout. Elements are kept by id and updated in place,
// so the CSS transitions in styles.css animate every change.
import { layoutSankey, UNALLOCATED_ID } from '../../../packages/core/src/index.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const cut = (s, n) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1))}\u2026` : s);

/**
 * @param {HTMLElement} host
 * @returns {{update:(graph:any,result:any,o:{format:(v:bigint)=>string,kindOf:(id:string)=>string,title:string})=>boolean}}
 */
export function createSankey(host) {
  const svg = svgEl('svg', { class: 'sankey', role: 'group', preserveAspectRatio: 'xMinYMin meet' });
  const title = svgEl('title');
  const root = svgEl('g');
  const gLinks = svgEl('g', { class: 'links' });
  const gPills = svgEl('g', { class: 'pills' });
  const gNodes = svgEl('g', { class: 'nodes' });
  root.append(gLinks, gNodes, gPills);
  svg.append(title, root);
  host.append(svg);
  const legend = document.createElement('ul');
  legend.className = 'sk-legend';
  host.append(legend);
  /** @type {Map<string, SVGElement>} */ const nodeEls = new Map();
  /** @type {Map<string, SVGElement>} */ const linkEls = new Map();
  /** @type {Map<string, SVGElement>} */ const pillEls = new Map();

  const highlight = (id) => {
    svg.classList.toggle('hl', id !== null);
    for (const [lid, el] of linkEls) el.classList.toggle('on', id !== null && (el.dataset.from === id || el.dataset.to === id));
  };

  function sync(map, parent, keys, make) {
    for (const [k, el] of map) if (!keys.has(k)) { el.remove(); map.delete(k); }
    for (const k of keys) if (!map.has(k)) { const el = make(k); el.classList.add('enter'); parent.append(el); map.set(k, el); }
  }

  return {
    update(graph, result, o) {
      const width = Math.max(300, Math.min(980, Math.floor(host.clientWidth || 640)));
      const narrow = width < 520;
      const leftPad = 24, labelW = narrow ? 118 : 200;
      const height = narrow ? 470 : 430;
      const layout = layoutSankey(graph, result, { width: width - leftPad - labelW, height, nodeWidth: 12, nodePad: narrow ? 12 : 16, margin: 8 });
      if (!layout.nodes.length) { svg.style.display = 'none'; legend.hidden = true; return false; }
      svg.style.display = '';
      // narrow: labels do not fit beside the ribbons, so the full names and amounts go in a list under the diagram
      legend.hidden = !narrow;
      legend.replaceChildren(...(narrow ? layout.nodes.map((n) => { const li = document.createElement('li'); li.dataset.kind = o.kindOf(n.id); const b = document.createElement('b'); b.textContent = n.label; li.append(b, ' ' + o.format(n.value)); return li; }) : []));
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.style.height = `${height}px`;
      svg.setAttribute('aria-label', o.title);
      title.textContent = o.title;
      root.setAttribute('transform', `translate(${leftPad},0)`);

      const outgoing = new Set(layout.links.map((l) => l.from));
      const labelOf = new Map(layout.nodes.map((n) => [n.id, n.label]));

      sync(nodeEls, gNodes, new Set(layout.nodes.map((n) => n.id)), (id) => {
        const g = svgEl('g', { class: 'node', tabindex: '0', role: 'img' });
        g.append(svgEl('rect', { rx: '3' }), svgEl('text', { class: 'lbl' }), svgEl('title'));
        g.addEventListener('mouseenter', () => highlight(id));
        g.addEventListener('mouseleave', () => highlight(null));
        g.addEventListener('focus', () => highlight(id));
        g.addEventListener('blur', () => highlight(null));
        return g;
      });
      for (const n of layout.nodes) {
        const g = nodeEls.get(n.id);
        const kind = o.kindOf(n.id);
        g.setAttribute('class', `node k-${kind}${g.classList.contains('enter') ? ' enter' : ''}`);
        g.style.transform = `translate(${n.x}px, ${n.y}px)`;
        const rect = g.firstChild;
        rect.setAttribute('width', n.w); rect.setAttribute('height', n.h);
        rect.style.height = `${n.h}px`;
        const text = `${n.label} ${o.format(n.value)}`;
        g.setAttribute('aria-label', text);
        g.lastChild.textContent = text;
        const t = g.children[1];
        t.replaceChildren();
        const isSource = n.layer === 0 && !layout.links.some((l) => l.to === n.id);
        if (isSource) {
          if (n.h > 56) { // vertical label inside the left margin
            t.setAttribute('transform', `translate(-8, ${n.h / 2}) rotate(-90)`);
            t.setAttribute('text-anchor', 'middle');
            t.setAttribute('x', 0); t.setAttribute('y', 0);
            t.append(cut(n.label, Math.floor(n.h / 7)));
          }
        } else {
          const cx = n.x + n.w + 8;
          const room = width - leftPad - cx;
          const chars = Math.max(6, Math.floor(room / 7.2));
          t.removeAttribute('transform');
          t.setAttribute('text-anchor', 'start');
          t.setAttribute('x', n.w + 8);
          if (outgoing.has(n.id) && narrow) { /* label lives in the legend list */ }
          else if (outgoing.has(n.id)) { // a middle node: label above it, so links do not cross the text
            const a = svgEl('tspan', { x: 0, y: -7, class: 'name' });
            a.textContent = narrow ? cut(n.label, 16) : cut(`${n.label}  ${o.format(n.value)}`, chars + 14);
            t.setAttribute('x', 0);
            t.append(a);
          } else if (n.h >= 30 || !outgoing.has(n.id)) {
            const two = n.h >= 26;
            const a = svgEl('tspan', { x: n.w + 8, y: two ? n.h / 2 - 7 : n.h / 2, dy: two ? '0.35em' : '0.35em', class: 'name' });
            a.textContent = cut(n.label, chars);
            const b = svgEl('tspan', { x: n.w + 8, dy: '1.25em', class: 'amt' });
            b.textContent = o.format(n.value);
            if (two) t.append(a, b);
            else { a.textContent = narrow ? cut(n.label, chars) : cut(`${n.label}  ${o.format(n.value)}`, chars); t.append(a); }
          } else {
            const a = svgEl('tspan', { x: n.w + 8, y: n.h / 2, dy: '0.35em', class: 'name' });
            a.textContent = cut(`${n.label}  ${o.format(n.value)}`, chars);
            t.append(a);
          }
        }
      }

      sync(linkEls, gLinks, new Set(layout.links.map((l) => l.id)), () => {
        const p = svgEl('path', { class: 'link', fill: 'none' });
        p.append(svgEl('title'));
        return p;
      });
      const spill = [];
      for (const l of layout.links) {
        const p = linkEls.get(l.id);
        p.setAttribute('class', `link ${l.kind} k-${o.kindOf(l.kind === 'spill' ? l.from : l.to)}${p.classList.contains('enter') ? ' enter' : ''}`);
        p.dataset.from = l.from; p.dataset.to = l.to;
        p.setAttribute('d', l.path);
        p.style.setProperty('d', `path("${l.path}")`);
        p.setAttribute('stroke-width', l.width.toFixed(2));
        p.style.strokeWidth = `${l.width.toFixed(2)}px`;
        p.firstChild.textContent = `${labelOf.get(l.from)} to ${labelOf.get(l.to)}: ${o.format(l.value)}${l.kind === 'spill' ? ' (overflow)' : l.kind === 'unallocated' ? ' (unallocated)' : ''}`;
        if (l.kind === 'spill') spill.push(l);
      }
      sync(pillEls, gPills, new Set(spill.map((l) => l.id)), () => {
        const g = svgEl('g', { class: 'pill', 'aria-hidden': 'true' });
        g.append(svgEl('rect', { rx: '9', height: '18' }), svgEl('text', { y: '9', dy: '0.35em', 'text-anchor': 'middle' }));
        return g;
      });
      for (const l of spill) {
        const a = layout.nodes.find((n) => n.id === l.from), b = layout.nodes.find((n) => n.id === l.to);
        const g = pillEls.get(l.id);
        const label = `overflow ${o.format(l.value)}`;
        const w = label.length * 6.4 + 14;
        const mx = (a.x + a.w + b.x) / 2, my = (l.y0 + l.y1) / 2;
        g.style.transform = `translate(${mx}px, ${my - 9}px)`;
        g.firstChild.setAttribute('width', w); g.firstChild.setAttribute('x', -w / 2);
        g.lastChild.textContent = label;
      }
      return true;
    },
  };
}

export { UNALLOCATED_ID };
