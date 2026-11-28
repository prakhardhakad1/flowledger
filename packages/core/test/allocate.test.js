import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allocate, parseGraph, FlowLedgerError } from '../src/index.js';

const src = (a = 'source', x = {}) => ({ id: 'in', type: a, ...x });
const sink = (id, x = {}) => ({ id, type: 'sink', ...x });
const ed = (to, x = {}) => ({ from: 'in', to, mode: 'remainder', ...x });
const run = (nodes, edges, inputs) => allocate({ nodes, edges }, inputs);

test('priority tiers fill in order, later tiers get the rest', () => {
  const r = run([src(), sink('a'), sink('b'), sink('c')], [ed('a', { mode: 'fixed', amount: 70n, tier: 0 }), ed('b', { mode: 'fixed', amount: 70n, tier: 1 }), ed('c', { tier: 2 })], { in: 100n });
  assert.deepEqual(r.sinks, { a: 70n, b: 30n, c: 0n });
  assert.equal(r.unallocated, 0n);
});

test('fixed amounts and percent split of what is left after fixed', () => {
  const r = run([src(), sink('a'), sink('b'), sink('c')], [ed('a', { mode: 'fixed', amount: 200n }), ed('b', { mode: 'percent', bps: 5000 }), ed('c', { mode: 'percent', bps: 2500 })], { in: 1000n });
  assert.deepEqual(r.sinks, { a: 200n, b: 400n, c: 200n });
  assert.equal(r.unallocated, 200n); // 25% never claimed stays in the source
});

test('percent largest remainder: 1 paisa goes by node id', () => {
  const r = run([src(), sink('z'), sink('m'), sink('a')], [ed('z', { mode: 'percent', bps: 3333 }), ed('m', { mode: 'percent', bps: 3333 }), ed('a', { mode: 'percent', bps: 3334 })], { in: 1n });
  assert.equal(r.sinks.a + r.sinks.m + r.sinks.z, 1n);
  assert.equal(r.sinks.a, 1n); // exact remainder largest (.3334)
  const q = run([src(), sink('z'), sink('m'), sink('a')], [ed('z', { mode: 'percent', bps: 3333 }), ed('m', { mode: 'percent', bps: 3333 }), ed('a', { mode: 'percent', bps: 3333 })], { in: 1n });
  assert.equal(q.sinks.a + q.sinks.m + q.sinks.z, 0n); // 99.99% of 1 floors to 0
  const w = run([src(), sink('z'), sink('m'), sink('a')], [ed('z', { mode: 'percent', bps: 3333 }), ed('m', { mode: 'percent', bps: 3333 }), ed('a', { mode: 'percent', bps: 3333 })], { in: 10000n });
  assert.deepEqual(w.sinks, { a: 3333n, m: 3333n, z: 3333n });
  assert.equal(w.unallocated, 1n);
});

test('remainder edges split equally; the extra unit goes to the smallest node id', () => {
  const r = run([src(), sink('b'), sink('a'), sink('c')], [ed('b'), ed('a'), ed('c')], { in: 100n });
  assert.deepEqual(r.sinks, { a: 34n, b: 33n, c: 33n });
});

test('edge cap keeps the rest for later tiers; min blocks small flows', () => {
  const r = run([src(), sink('a'), sink('b'), sink('c')], [ed('a', { mode: 'fixed', amount: 500n, cap: 120n, tier: 0 }), ed('b', { mode: 'fixed', amount: 5n, min: 10n, tier: 1 }), ed('c', { tier: 2 })], { in: 1000n });
  assert.deepEqual(r.sinks, { a: 120n, b: 0n, c: 880n });
  assert.equal(r.edges['in>b'].status, 'below-min');
  assert.ok(r.trace.some((t) => t.kind === 'min'));
});

test('min boundary: exactly min moves', () => {
  const r = run([src(), sink('a')], [ed('a', { mode: 'fixed', amount: 10n, min: 10n })], { in: 10n });
  assert.equal(r.sinks.a, 10n);
});

test('gate boundary: open at exactly minInflow, closed one below', () => {
  const g = (v) => run([src(), sink('a'), sink('b')], [ed('a', { mode: 'fixed', amount: 1n, tier: 0, gate: { minInflow: 100n } }), ed('b', { tier: 1 })], { in: v });
  assert.equal(g(100n).sinks.a, 1n);
  assert.equal(g(99n).sinks.a, 0n);
  assert.equal(g(99n).edges['in>a'].status, 'gated');
  assert.equal(g(99n).sinks.b, 99n);
  assert.equal(g(101n).sinks.a, 1n);
});

test('node cap overflows to the spill node; chains work', () => {
  const nodes = [src(), { id: 'b1', type: 'bucket', cap: 10n, spillTo: 'b2' }, { id: 'b2', type: 'sink', cap: 20n, spillTo: 'b3' }, sink('b3', { cap: 5n, spillTo: 'b4' }), sink('b4')];
  const r = run(nodes, [ed('b1')], { in: 100n });
  // b1 is a bucket with no outgoing edges: it keeps 10, spills 90 -> b2 keeps 20, spills 70 -> b3 keeps 5, spills 65 -> b4
  assert.equal(r.nodes.b1.retained, 10n);
  assert.equal(r.sinks.b2, 20n);
  assert.equal(r.sinks.b3, 5n);
  assert.equal(r.sinks.b4, 65n);
  assert.equal(r.unallocated, 10n); // b1's retained bucket money
  assert.equal(Object.values(r.sinks).reduce((a, b) => a + b, 0n) + r.unallocated, 100n);
});

test('capped node without spillTo reports unallocated excess', () => {
  const r = run([src(), sink('a', { cap: 30n })], [ed('a')], { in: 100n });
  assert.equal(r.sinks.a, 30n);
  assert.equal(r.nodes.a.excess, 70n);
  assert.equal(r.unallocated, 70n);
});

test('zero inflow gives zeros everywhere', () => {
  const r = run([src(), sink('a'), sink('b')], [ed('a', { mode: 'percent', bps: 5000 }), ed('b', { tier: 1 })], { in: 0n });
  assert.deepEqual(r.sinks, { a: 0n, b: 0n });
  assert.equal(r.unallocated, 0n);
  assert.equal(r.total, 0n);
});

test('multiple sources and defaults from node.amount', () => {
  const nodes = [{ id: 's1', type: 'source', amount: 10n }, { id: 's2', type: 'source', amount: 5n }, sink('k')];
  const r = allocate({ nodes, edges: [{ from: 's1', to: 'k', mode: 'remainder' }, { from: 's2', to: 'k', mode: 'remainder' }] });
  assert.equal(r.sinks.k, 15n);
  assert.equal(r.total, 15n);
  assert.equal(allocate({ nodes, edges: [{ from: 's1', to: 'k', mode: 'remainder' }, { from: 's2', to: 'k', mode: 'remainder' }] }, { s1: 1n }).sinks.k, 6n);
});

test('bad input is rejected', () => {
  const g = { nodes: [src(), sink('a')], edges: [ed('a')] };
  assert.throws(() => allocate(g, { a: 5n }), { code: 'BAD_INPUT' });
  assert.throws(() => allocate(g, { in: -1n }), { code: 'BAD_AMOUNT' });
  assert.throws(() => allocate(g, { in: 1.5 }), (e) => e instanceof FlowLedgerError);
});

test('trace explains every move and is numbered', () => {
  const r = run([src(), sink('a'), sink('b')], [ed('a', { mode: 'percent', bps: 2500 }), ed('b', { tier: 1 })], { in: 1000n });
  assert.deepEqual(r.trace.map((t) => t.n), r.trace.map((_, i) => i + 1));
  const moved = r.trace.filter((t) => t.kind === 'edge' && t.amount > 0n);
  assert.equal(moved.length, 2);
  for (const t of r.trace) { assert.ok(t.rule && t.why && typeof t.amount === 'bigint'); }
  assert.match(moved[0].why, /25% of 1000/);
});

test('example graphs conserve money and show spill and gate', () => {
  const dir = new URL('../examples/', import.meta.url);
  const f = allocate(parseGraph(readFileSync(new URL('freelancer.json', dir), 'utf8')));
  assert.equal(f.total, 15000000n);
  assert.equal(Object.values(f.sinks).reduce((a, b) => a + b, 0n) + f.unallocated, f.total);
  assert.equal(f.sinks.emergency, 2500000n);
  assert.ok(f.nodes.emergency.spilled > 0n);
  const a = allocate(parseGraph(readFileSync(new URL('agent-budget.json', dir), 'utf8')));
  assert.equal(Object.values(a.sinks).reduce((x, y) => x + y, 0n) + a.unallocated, a.total);
  assert.equal(a.sinks.premium, 20000000n);
  assert.equal(a.sinks.evals, 2000000n);
});
