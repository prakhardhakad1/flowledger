import { cmp } from './errors.js';

export const UNALLOCATED_ID = '__unallocated';

/**
 * Layered longest-path Sankey layout. Pure data, no DOM.
 * Numbers are used for pixels only; `value` fields stay BigInt.
 * @param {import('./graph.js').Graph} graph
 * @param {import('./allocate.js').Result} result
 * @param {{width?:number,height?:number,nodeWidth?:number,nodePad?:number,margin?:number}} [opts]
 */
export function layoutSankey(graph, result, opts = {}) {
  const { width = 900, height = 500, nodeWidth = 14, nodePad = 16, margin = 10 } = opts;
  const meta = new Map(graph.nodes.map((n) => [n.id, n]));
  /** raw links */
  const links = [];
  for (const [id, e] of Object.entries(result.edges)) if (e.amount > 0n) links.push({ id, from: e.from, to: e.to, value: e.amount, kind: 'edge' });
  for (const n of graph.nodes) {
    const r = result.nodes[n.id];
    if (r.spilled > 0n) links.push({ id: `spill:${n.id}`, from: n.id, to: n.spillTo, value: r.spilled, kind: 'spill' });
    const lost = (n.type === 'sink' ? 0n : r.retained) + (r.excess - r.spilled);
    if (lost > 0n) links.push({ id: `unallocated:${n.id}`, from: n.id, to: UNALLOCATED_ID, value: lost, kind: 'unallocated' });
  }
  links.sort((a, b) => cmp(a.id, b.id));

  const inSum = new Map(), outSum = new Map();
  for (const [id, v] of Object.entries(result.inputs)) inSum.set(id, v);
  for (const l of links) {
    inSum.set(l.to, (inSum.get(l.to) ?? 0n) + l.value);
    outSum.set(l.from, (outSum.get(l.from) ?? 0n) + l.value);
  }
  const ids = [...new Set([...inSum.keys(), ...outSum.keys()])].filter((id) => (inSum.get(id) ?? 0n) > 0n || (outSum.get(id) ?? 0n) > 0n);
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  ids.sort((a, b) => cmp(a, b));
  const incoming = new Map(ids.map((i) => [i, []]));
  const outgoing = new Map(ids.map((i) => [i, []]));
  for (const l of links) { incoming.get(l.to).push(l); outgoing.get(l.from).push(l); }

  // longest-path layers
  const layer = new Map();
  const depth = (id) => {
    if (layer.has(id)) return layer.get(id);
    const l = incoming.get(id).reduce((m, k) => Math.max(m, depth(k.from) + 1), 0);
    layer.set(id, l);
    return l;
  };
  ids.forEach(depth);
  let maxLayer = Math.max(0, ...layer.values());
  for (const id of ids) if (outgoing.get(id).length === 0 && incoming.get(id).length > 0) layer.set(id, maxLayer);
  maxLayer = Math.max(0, ...layer.values());

  const val = (id) => { const a = inSum.get(id) ?? 0n, b = outSum.get(id) ?? 0n; return a > b ? a : b; };
  const layers = Array.from({ length: maxLayer + 1 }, (_, i) => ids.filter((id) => layer.get(id) === i));
  let ky = Infinity;
  for (const col of layers) {
    if (!col.length) continue;
    const sum = col.reduce((s, id) => s + Number(val(id)), 0);
    if (sum > 0) ky = Math.min(ky, (height - 2 * margin - nodePad * (col.length - 1)) / sum);
  }
  if (!Number.isFinite(ky) || ky <= 0) ky = 0;

  const nodeMap = new Map();
  const stepX = maxLayer ? (width - 2 * margin - nodeWidth) / maxLayer : 0;
  const place = (col) => {
    const hs = col.map((id) => Math.max(Number(val(id)) * ky, 1));
    const used = hs.reduce((a, b) => a + b, 0) + nodePad * (col.length - 1);
    let y = Math.max(margin, (height - used) / 2);
    col.forEach((id, i) => {
      nodeMap.set(id, { id, label: meta.get(id)?.label ?? (id === UNALLOCATED_ID ? 'Unallocated' : id), type: meta.get(id)?.type ?? 'sink', layer: layer.get(id), x: margin + layer.get(id) * stepX, y, w: nodeWidth, h: hs[i], value: val(id) });
      y += hs[i] + nodePad;
    });
  };
  const bary = (id, side) => {
    const ls = side === 'in' ? incoming.get(id) : outgoing.get(id);
    if (!ls.length) return null;
    let s = 0, w = 0;
    for (const l of ls) { const o = nodeMap.get(side === 'in' ? l.from : l.to); const v = Number(l.value); s += (o.y + o.h / 2) * v; w += v; }
    return s / w;
  };
  // initial order: graph order then id
  layers.forEach((col) => col.sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9) || cmp(a, b)));
  layers.forEach(place);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= maxLayer; i++) { reorder(layers[i], 'in'); place(layers[i]); }
    for (let i = maxLayer - 1; i >= 0; i--) { reorder(layers[i], 'out'); place(layers[i]); }
  }
  function reorder(col, side) {
    const key = new Map(col.map((id) => [id, bary(id, side) ?? nodeMap.get(id).y]));
    col.sort((a, b) => key.get(a) - key.get(b) || cmp(a, b));
  }

  // link geometry
  const outOff = new Map(), inOff = new Map();
  const cy = (id) => nodeMap.get(id).y + nodeMap.get(id).h / 2;
  for (const id of ids) {
    outgoing.get(id).sort((a, b) => cy(a.to) - cy(b.to) || cmp(a.id, b.id));
    incoming.get(id).sort((a, b) => cy(a.from) - cy(b.from) || cmp(a.id, b.id));
    outOff.set(id, 0); inOff.set(id, 0);
  }
  const outLinks = [];
  for (const l of links) {
    const a = nodeMap.get(l.from), b = nodeMap.get(l.to);
    const w = Math.max(Number(l.value) * ky, 1);
    l.width = w;
    outLinks.push({ l, a, b });
  }
  for (const id of ids) {
    let o = 0;
    for (const l of outgoing.get(id)) { l.y0 = nodeMap.get(id).y + o + l.width / 2; o += l.width; }
    let k = 0;
    for (const l of incoming.get(id)) { l.y1 = nodeMap.get(id).y + k + l.width / 2; k += l.width; }
  }
  for (const { l, a, b } of outLinks) {
    const x0 = a.x + a.w, x1 = b.x, xm = (x0 + x1) / 2;
    l.path = `M${x0.toFixed(2)},${l.y0.toFixed(2)}C${xm.toFixed(2)},${l.y0.toFixed(2)} ${xm.toFixed(2)},${l.y1.toFixed(2)} ${x1.toFixed(2)},${l.y1.toFixed(2)}`;
  }
  const nodes = [...nodeMap.values()].sort((a, b) => a.layer - b.layer || a.y - b.y || cmp(a.id, b.id));
  const hidden = graph.nodes.map((n) => n.id).filter((id) => !nodeMap.has(id)).sort(cmp);
  return { width, height, nodeWidth, layers: maxLayer + 1, nodes, links, hidden };
}
