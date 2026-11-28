import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGraph, allocate, layoutSankey, renderSankeySvg, renderSankeyTable, formatINR } from '../src/index.js';
import { forAll, randomGraph } from './helpers/prng.js';

const ex = (f) => parseGraph(readFileSync(new URL(`../examples/${f}.json`, import.meta.url), 'utf8'));

test('layout is layered left to right and links connect node edges', () => {
  const g = ex('freelancer');
  const l = layoutSankey(g, allocate(g));
  const by = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
  assert.equal(by.income.layer, 0);
  assert.ok(by.tax.layer > by.income.layer);
  assert.ok(by.invest.layer >= by.emergency.layer);
  for (const k of l.links) {
    assert.match(k.path, /^M[\d.]+,[\d.]+C/);
    assert.ok(k.width >= 1);
    assert.ok(by[k.from].layer < by[k.to].layer);
  }
});

test('layout invariants hold on random graphs (property)', () => {
  forAll(150, (rng) => {
    const g = randomGraph(rng);
    const r = allocate(g);
    const l = layoutSankey(g, r, { width: 800, height: 400 });
    const ids = new Set(l.nodes.map((n) => n.id));
    for (const n of l.nodes) {
      assert.ok(n.x >= 0 && n.x + n.w <= 800 + 1e-6, 'x in bounds');
      assert.ok(Number.isFinite(n.y) && Number.isFinite(n.h) && n.h >= 1);
    }
    for (const k of l.links) { assert.ok(ids.has(k.from) && ids.has(k.to)); assert.ok(!k.path.includes('NaN')); }
    // nodes in the same layer do not overlap
    for (let i = 0; i < l.layers; i++) {
      const col = l.nodes.filter((n) => n.layer === i).sort((a, b) => a.y - b.y);
      for (let j = 1; j < col.length; j++) assert.ok(col[j].y >= col[j - 1].y + col[j - 1].h - 1e-6, 'no overlap');
    }
    // link value out of each source node never exceeds its value
    const out = new Map();
    for (const k of l.links) out.set(k.from, (out.get(k.from) ?? 0n) + k.value);
    for (const [id, v] of out) assert.ok(v <= l.nodes.find((n) => n.id === id).value);
    // total flow into unallocated equals result.unallocated
    const un = l.links.filter((k) => k.kind === 'unallocated').reduce((s, k) => s + k.value, 0n);
    assert.equal(un, r.unallocated);
  });
});

test('zero inflow layout does not crash and has no NaN', () => {
  const g = ex('freelancer');
  const l = layoutSankey(g, allocate(g, { income: 0n }));
  assert.deepEqual(l.nodes, []);
  assert.equal(l.hidden.length, g.nodes.length);
});

test('svg and table: accessible, escaped, formatted', () => {
  const g = ex('freelancer');
  g.nodes[0].label = 'A <b>&"x"';
  const l = layoutSankey(g, allocate(g));
  const svg = renderSankeySvg(l, { title: 'Month <1>', format: formatINR });
  assert.match(svg, /^<svg[^>]+role="group"/);
  assert.match(svg, /<title id="fl-t">Month &lt;1&gt;<\/title>/);
  assert.ok(!svg.includes('<b>'));
  assert.match(svg, /tabindex="0"/);
  assert.match(svg, /\u20B91,50,000\.00/);
  assert.ok(!svg.includes('NaN'));
  const t = renderSankeyTable(l, { format: formatINR });
  assert.match(t, /<th scope="col">Amount<\/th>/);
  assert.match(t, /Overflow/);
  assert.ok(!t.includes('<b>'));
});
