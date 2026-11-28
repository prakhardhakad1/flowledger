import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateGraph, assertValidGraph, topoOrder, allocate, FlowLedgerError } from '../src/index.js';

const n = (id, type = 'bucket', x = {}) => ({ id, type, ...x });
const e = (from, to, x = {}) => ({ from, to, mode: 'remainder', ...x });
const codes = (g) => validateGraph(g).errors.map((x) => x.code);

test('valid graph passes', () => {
  assert.deepEqual(validateGraph({ nodes: [n('a', 'source'), n('b', 'sink')], edges: [e('a', 'b')] }), { ok: true, errors: [] });
});

test('cycle is rejected with the path', () => {
  const g = { nodes: [n('a', 'source'), n('b'), n('c'), n('z', 'sink')], edges: [e('a', 'b'), e('b', 'c'), e('c', 'b'), e('c', 'z')] };
  const r = validateGraph(g);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'CYCLE');
  assert.deepEqual(r.errors[0].cycle, ['b', 'c', 'b']);
  assert.match(r.errors[0].message, /b -> c -> b/);
  assert.throws(() => allocate(g), (x) => x instanceof FlowLedgerError && x.code === 'CYCLE' && x.cycle.join() === 'b,c,b');
});

test('spill link can form a cycle', () => {
  const g = { nodes: [n('a', 'source'), n('b', 'bucket', { cap: 1n, spillTo: 'c' }), n('c', 'bucket', { cap: 1n, spillTo: 'b' })], edges: [e('a', 'b')] };
  assert.equal(validateGraph(g).errors[0].code, 'CYCLE');
});

test('longer cycle path starts at smallest id and closes', () => {
  const g = { nodes: [n('s', 'source'), n('x'), n('m'), n('k')], edges: [e('s', 'x'), e('x', 'm'), e('m', 'k'), e('k', 'x')] };
  assert.deepEqual(validateGraph(g).errors[0].cycle, ['k', 'x', 'm', 'k']);
});

test('structural errors', () => {
  assert.ok(codes({ nodes: [n('a'), n('a')], edges: [] }).includes('DUPLICATE_NODE'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b')], edges: [e('a', 'b'), e('a', 'b')] }).includes('DUPLICATE_EDGE'));
  assert.ok(codes({ nodes: [n('a', 'source')], edges: [e('a', 'q')] }).includes('UNKNOWN_NODE'));
  assert.ok(codes({ nodes: [n('a', 'source')], edges: [e('a', 'a')] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'sink'), n('b')], edges: [e('a', 'b')] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b', 'source')], edges: [e('a', 'b')] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b')], edges: [e('a', 'b', { mode: 'percent', bps: 10001 })] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b'), n('c')], edges: [e('a', 'b', { mode: 'percent', bps: 6000 }), e('a', 'c', { mode: 'percent', bps: 4001 })] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b')], edges: [e('a', 'b', { mode: 'fixed' })] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b')], edges: [e('a', 'b', { mode: 'fixed', amount: 1.5 })] }).includes('BAD_AMOUNT'));
  assert.ok(codes({ nodes: [n('a', 'source', { cap: 1n, spillTo: 'a' })], edges: [] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b', 'bucket', { spillTo: 'a' })], edges: [] }).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'source'), n('b', 'bucket', { cap: 1n, spillTo: 'zz' })], edges: [] }).includes('UNKNOWN_NODE'));
  assert.ok(codes(null).includes('BAD_GRAPH'));
  assert.ok(codes({ nodes: [n('a', 'weird')], edges: [] }).includes('BAD_GRAPH'));
});

test('percent sums are per node and tier', () => {
  const g = { nodes: [n('a', 'source'), n('b'), n('c')], edges: [e('a', 'b', { mode: 'percent', bps: 8000, tier: 0 }), e('a', 'c', { mode: 'percent', bps: 8000, tier: 1 })] };
  assert.equal(validateGraph(g).ok, true);
});

test('assertValidGraph throws; topoOrder is deterministic', () => {
  assert.throws(() => assertValidGraph({ nodes: [], edges: [e('a', 'b')] }), { code: 'UNKNOWN_NODE' });
  const g = { nodes: [n('c', 'sink'), n('b'), n('a', 'source'), n('d', 'sink')], edges: [e('a', 'b'), e('b', 'c'), e('b', 'd')] };
  assert.deepEqual(topoOrder(g), ['a', 'b', 'c', 'd']);
  assert.deepEqual(topoOrder({ nodes: [...g.nodes].reverse(), edges: [...g.edges].reverse() }), ['a', 'b', 'c', 'd']);
});

test('does not mutate the input graph', () => {
  const g = { nodes: [n('b', 'sink'), n('a', 'source', { amount: 5n })], edges: [e('a', 'b')] };
  const copy = structuredClone(g);
  allocate(g);
  assert.deepEqual(g, copy);
});
