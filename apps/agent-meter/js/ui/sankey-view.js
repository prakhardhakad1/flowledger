// Sankey of the live budget: core layoutSankey for the geometry, own SVG for dark mode, labels and colours.
import { layoutSankey, UNALLOCATED_ID, renderSankeyTable } from '../../../../packages/core/src/index.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Colour slot for a node id: pools get --p0.., reserve and unallocated are neutral.
 * @param {string} id @param {string[]} poolIds
 */
function slot(id, poolIds) {
  const base = id.replace(/^(spent|room):/, '');
  const i = poolIds.indexOf(base);
  return i >= 0 ? `var(--p${i % 8})` : id === 'reserve' ? 'var(--reserve)' : id === 'budget' ? 'var(--accent)' : 'var(--dim)';
}

/**
 * @param {any} graph core graph @param {any} result core result
 * @param {{width:number,height:number,poolIds:string[],fmt:(v:bigint)=>string}} o
 * @returns {{svg:string,table:string}}
 */
export function renderFlow(graph, result, o) {
  const narrow = o.width < 520;
  const layout = layoutSankey(graph, result, { width: o.width, height: o.height, nodeWidth: narrow ? 10 : 14, nodePad: narrow ? 10 : 12, margin: 8 });
  const label = new Map(layout.nodes.map((n) => [n.id, n.label]));
  const lastLayer = layout.layers - 1;
  const links = layout.links.map((l) => {
    const c = l.kind === 'edge' ? slot(l.to, o.poolIds) : slot(l.from, o.poolIds);
    const kind = l.kind === 'spill' ? ' spill' : l.kind === 'unallocated' ? ' unalloc' : '';
    const t = `${label.get(l.from)} to ${label.get(l.to)}: ${o.fmt(l.value)}${l.kind === 'spill' ? ' (downgrade spillway)' : l.kind === 'unallocated' ? ' (unallocated)' : ''}`;
    return `<path class="lk${kind}" d="${l.path}" stroke="${c}" stroke-width="${Math.max(1, l.width).toFixed(2)}"><title>${esc(t)}</title></path>`;
  }).join('');
  const nodes = layout.nodes.map((n) => {
    const c = n.id === UNALLOCATED_ID ? 'var(--dim)' : slot(n.id, o.poolIds);
    const room = n.id.startsWith('room:');
    const last = n.layer === lastLayer && lastLayer > 0;
    const tx = last ? n.x - 6 : n.x + n.w + 6;
    const text = `${n.label} ${o.fmt(n.value)}`;
    const showLabel = n.h >= (narrow ? 13 : 11);
    const short = narrow ? n.label.replace(' headroom', ' room').replace(' spent', ' spent') : n.label;
    return `<g tabindex="0" role="img" aria-label="${esc(text)}" class="nd${room ? ' room' : ''}"><rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.w}" height="${Math.max(1, n.h).toFixed(1)}" rx="2" fill="${c}" stroke="${c}"><title>${esc(text)}</title></rect>${showLabel ? `<text x="${tx.toFixed(1)}" y="${(n.y + n.h / 2).toFixed(1)}" dy="0.35em" text-anchor="${last ? 'end' : 'start'}"><tspan class="nm">${esc(short)}</tspan> <tspan class="vl">${esc(o.fmt(n.value))}</tspan></text>` : ''}</g>`;
  }).join('');
  const svg = `<svg viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" role="group" aria-label="Budget flow: run budget to reserve, spent and headroom per pool. A table with the same numbers is available."><g>${links}</g><g>${nodes}</g></svg>`;
  return { svg, table: renderSankeyTable(layout, { caption: 'Budget flow, same numbers as the diagram', format: o.fmt }) };
}
