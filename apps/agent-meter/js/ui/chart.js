// Cumulative spend chart: governed vs ungoverned vs the budget line. Click or key to scrub.
const W = 800, H = 220, L = 46, R = 12, T = 14, B = 26;

/**
 * @param {{budget:bigint,reserve:bigint,frames:any[],ungov:any[],tick:number,fmt:(v:bigint)=>string}} o
 */
export function renderChart(o) {
  const N = o.frames.length - 1;
  const maxV = [o.budget, o.ungov[N].demand, o.frames[N].spentTotal].reduce((a, b) => (a > b ? a : b));
  const x = (i) => L + ((W - L - R) * i) / Math.max(1, N);
  const y = (v) => T + (H - T - B) * (1 - Number((v * 10000n) / (maxV || 1n)) / 10000);
  const line = (get, a, b) => { const pts = []; for (let i = a; i <= b; i++) pts.push(`${x(i).toFixed(1)},${y(get(i)).toFixed(1)}`); return pts.join(' '); };
  const gov = (i) => o.frames[i].spentTotal, dem = (i) => o.ungov[i].demand, bur = (i) => o.ungov[i].burned;
  const stop = o.ungov[N].stoppedAt;
  const marks = o.frames.flatMap((f) => f.events.filter((e) => e.level === 'cap').map((e) => `<path class="mk" d="M${x(f.tick).toFixed(1)} ${(H - B - 2).toFixed(1)} l-5 -9 h10z"><title>${e.text.replace(/[<&>"]/g, '')}</title></path>`)).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((p) => { const v = (maxV * BigInt(Math.round(p * 100))) / 100n; return `<g><line class="gr" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${y(v).toFixed(1)}" dy="0.35em" text-anchor="end">${o.fmt(v)}</text></g>`; }).join('');
  const cur = x(o.tick).toFixed(1);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative spend by tick. Without the governor, demand reaches ${o.fmt(o.ungov[N].demand)} against a budget of ${o.fmt(o.budget)}${stop ? `, and the run hard-stops at task ${stop}` : ''}. With the governor, spend ends at ${o.fmt(o.frames[N].spentTotal)}.">
${ticks}
<line class="bud" x1="${L}" x2="${W - R}" y1="${y(o.budget).toFixed(1)}" y2="${y(o.budget).toFixed(1)}"/><text class="ax bt" x="${W - R}" y="${(y(o.budget) - 5).toFixed(1)}" text-anchor="end">BUDGET ${o.fmt(o.budget)}</text>
<line class="res" x1="${L}" x2="${W - R}" y1="${y(o.budget - o.reserve).toFixed(1)}" y2="${y(o.budget - o.reserve).toFixed(1)}"/>
<polyline class="ln dem ghost" points="${line(dem, 0, N)}"/><polyline class="ln gov ghost" points="${line(gov, 0, N)}"/>
<polyline class="ln dem" points="${line(dem, 0, o.tick)}"/>
<polyline class="ln gov" points="${line(gov, 0, o.tick)}"/>
${stop ? `<g><line class="stp" x1="${x(stop).toFixed(1)}" x2="${x(stop).toFixed(1)}" y1="${T}" y2="${H - B}"/><text class="ax" x="${(x(stop) + 5).toFixed(1)}" y="${T + 10}">hard stop, task ${stop}</text></g>` : ''}
${marks}
<line class="cur" x1="${cur}" x2="${cur}" y1="${T}" y2="${H - B}"/>
<text class="ax" x="${L}" y="${H - 6}">task 0</text><text class="ax" x="${W - R}" y="${H - 6}" text-anchor="end">task ${N}</text>
<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" data-n="${N}"/>
</svg>`;
}

/** Map a pointer x to a tick. @param {SVGElement} svg @param {number} clientX @param {number} N */
export function tickFromX(svg, clientX, N) {
  const r = svg.getBoundingClientRect();
  const vx = ((clientX - r.left) / r.width) * W;
  return Math.max(0, Math.min(N, Math.round(((vx - L) / (W - L - R)) * N)));
}
