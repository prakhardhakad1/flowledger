import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGraph, stringify, serializeResult, allocate, validateGraph } from '../src/index.js';
import { forAll, randomGraph } from './helpers/prng.js';

test('JSON.stringify throws on BigInt but stringify writes strings', () => {
  assert.throws(() => JSON.stringify({ a: 1n }), TypeError);
  assert.equal(stringify({ a: 12345678901234567890n, b: [1n] }), '{"a":"12345678901234567890","b":["1"]}');
});

test('parseGraph converts amount fields to BigInt, accepts text or object, does not mutate', () => {
  const obj = { nodes: [{ id: 'a', type: 'source', amount: '100' }, { id: 'b', type: 'sink', cap: '5', spillTo: 'a' }], edges: [{ from: 'a', to: 'b', mode: 'fixed', amount: '7', cap: '9', min: '1', gate: { minInflow: '3' } }] };
  const copy = structuredClone(obj);
  const g = parseGraph(obj);
  assert.deepEqual(obj, copy);
  assert.equal(g.nodes[0].amount, 100n);
  assert.equal(g.nodes[1].cap, 5n);
  assert.deepEqual([g.edges[0].amount, g.edges[0].cap, g.edges[0].min, g.edges[0].gate.minInflow], [7n, 9n, 1n, 3n]);
  assert.deepEqual(parseGraph(JSON.stringify(obj)), g);
});

test('parseGraph rejects bad amounts and bad json', () => {
  assert.throws(() => parseGraph({ nodes: [{ id: 'a', type: 'source', amount: '1.5' }], edges: [] }), { code: 'BAD_AMOUNT' });
  assert.throws(() => parseGraph({ nodes: [{ id: 'a', type: 'source', amount: -1 }], edges: [] }), { code: 'BAD_AMOUNT' });
  assert.throws(() => parseGraph('{nope'), { code: 'BAD_JSON' });
  assert.throws(() => parseGraph('{"nodes":1}'), { code: 'BAD_GRAPH' });
});

test('round trip: parse(stringify(graph)) allocates the same (property)', () => {
  forAll(150, (rng) => {
    const g = randomGraph(rng);
    const back = parseGraph(stringify(g));
    assert.deepEqual(back, g);
    assert.deepEqual(allocate(back), allocate(g));
  });
});

test('serializeResult gives valid JSON with string amounts', () => {
  const g = parseGraph(readFileSync(new URL('../examples/freelancer.json', import.meta.url), 'utf8'));
  const r = JSON.parse(serializeResult(allocate(g)));
  assert.equal(r.total, '15000000');
  assert.equal(typeof r.sinks.tax, 'string');
  assert.equal(validateGraph(g).ok, true);
});
