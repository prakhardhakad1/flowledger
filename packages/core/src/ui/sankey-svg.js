/** Colour-blind-safe palette (Okabe-Ito). */
export const PALETTE = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#7A7A7A'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Render a layout to an SVG string. No DOM needed; set it with innerHTML.
 * @param {ReturnType<import('../sankey.js').layoutSankey>} layout
 * @param {{title?:string,desc?:string,format?:(v:bigint)=>string,palette?:string[],font?:string}} [o]
 */
export function renderSankeySvg(layout, o = {}) {
  const { title = 'Money flow', desc = 'Sankey diagram of money moving between nodes. A table with the same numbers follows the diagram.', format = (v) => v.toString(), palette = PALETTE, font = '12px system-ui, sans-serif' } = o;
  const color = new Map(layout.nodes.map((n, i) => [n.id, n.id === '__unallocated' ? '#7A7A7A' : palette[i % palette.length]]));
  const label = new Map(layout.nodes.map((n) => [n.id, n.label]));
  const links = layout.links.map((l) => {
    const dash = l.kind === 'spill' ? ' stroke-dasharray="8 4"' : l.kind === 'unallocated' ? ' stroke-dasharray="2 3"' : '';
    return `<path d="${l.path}" fill="none" stroke="${color.get(l.from)}" stroke-opacity="0.45" stroke-width="${l.width.toFixed(2)}"${dash}><title>${esc(label.get(l.from))} to ${esc(label.get(l.to))}: ${esc(format(l.value))}${l.kind === 'spill' ? ' (overflow)' : l.kind === 'unallocated' ? ' (unallocated)' : ''}</title></path>`;
  }).join('');
  const nodes = layout.nodes.map((n) => {
    const last = n.layer === layout.layers - 1 && layout.layers > 1;
    const tx = last ? n.x - 6 : n.x + n.w + 6;
    const text = `${esc(n.label)} ${esc(format(n.value))}`;
    return `<g tabindex="0" role="img" aria-label="${text}"><rect x="${n.x.toFixed(2)}" y="${n.y.toFixed(2)}" width="${n.w}" height="${n.h.toFixed(2)}" fill="${color.get(n.id)}" stroke="#222" stroke-width="1"><title>${text}</title></rect><text x="${tx.toFixed(2)}" y="${(n.y + n.h / 2).toFixed(2)}" dy="0.35em" text-anchor="${last ? 'end' : 'start'}" fill="#111" style="paint-order:stroke;stroke:#fff;stroke-width:3px">${text}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" width="100%" role="group" aria-labelledby="fl-t fl-d" style="font:${font}"><title id="fl-t">${esc(title)}</title><desc id="fl-d">${esc(desc)}</desc><g class="links">${links}</g><g class="nodes">${nodes}</g></svg>`;
}

/**
 * Text alternative: an HTML table of every flow.
 * @param {ReturnType<import('../sankey.js').layoutSankey>} layout
 * @param {{caption?:string,format?:(v:bigint)=>string}} [o]
 */
export function renderSankeyTable(layout, o = {}) {
  const { caption = 'Money flows', format = (v) => v.toString() } = o;
  const label = new Map(layout.nodes.map((n) => [n.id, n.label]));
  const kind = { edge: 'Flow', spill: 'Overflow', unallocated: 'Unallocated' };
  const rows = layout.links.map((l) => `<tr><td>${esc(label.get(l.from))}</td><td>${esc(label.get(l.to))}</td><td style="text-align:right">${esc(format(l.value))}</td><td>${kind[l.kind]}</td></tr>`).join('');
  return `<table><caption>${esc(caption)}</caption><thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Amount</th><th scope="col">Type</th></tr></thead><tbody>${rows}</tbody></table>`;
}
