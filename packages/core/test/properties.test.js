import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, validateGraph, FlowLedgerError } from '../src/index.js';
import { forAll, randomGraph, shuffledGraph } from './helpers/prng.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0n);
const RUNS = 400;

function inputsFor(g, rng) {
  const inp = {};
  for (const n of g.nodes) if (n.type === 'source') inp[n.id] = rng.pick([0n, 1n, 2n, 3n, 99n, 101n, 1000003n, BigInt(rng.int(0, 1e9))]);
  return inp;
}

test('every random graph is valid (generator sanity)', () => {
  forAll(RUNS, (rng) => { const v = validateGraph(randomGraph(rng)); assert.deepEqual(v.errors, []); });
});

test('conservation: sum(sinks) + unallocated == sum(inputs), exactly', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const inp = inputsFor(g, rng);
    const r = allocate(g, inp);
    assert.equal(sum(Object.values(r.sinks)) + r.unallocated, sum(Object.values(inp)));
    assert.equal(r.total, sum(Object.values(inp)));
  });
});

test('per-node accounting and no negatives', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const r = allocate(g, inputsFor(g, rng));
    const into = new Map(g.nodes.map((n) => [n.id, r.inputs[n.id] ?? 0n]));
    for (const [, e] of Object.entries(r.edges)) { assert.ok(e.amount >= 0n); into.set(e.to, into.get(e.to) + e.amount); }
    for (const n of g.nodes) if (n.spillTo) into.set(n.spillTo, into.get(n.spillTo) + r.nodes[n.id].spilled);
    for (const n of g.nodes) {
      const x = r.nodes[n.id];
      assert.equal(x.inflow, into.get(n.id), `inflow of ${n.id}`);
      assert.equal(x.accepted + x.excess, x.inflow);
      assert.equal(x.retained, x.accepted - x.out);
      for (const v of Object.values(x)) assert.ok(v >= 0n);
    }
    assert.ok(r.unallocated >= 0n);
  });
});

test('caps are never exceeded; min and gates are respected', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const r = allocate(g, inputsFor(g, rng));
    for (const n of g.nodes) if (n.cap !== undefined) assert.ok(r.nodes[n.id].accepted <= n.cap, `node cap ${n.id}`);
    for (const e of g.edges) {
      const id = e.id, x = r.edges[id];
      if (e.cap !== undefined) assert.ok(x.amount <= e.cap, `edge cap ${id}`);
      if (e.min !== undefined) assert.ok(x.amount === 0n || x.amount >= e.min, `edge min ${id}`);
      if (e.gate && r.nodes[e.from].accepted < e.gate.minInflow) assert.equal(x.amount, 0n, `gate ${id}`);
      if (e.mode === 'fixed') assert.ok(x.amount <= e.amount);
    }
  });
});

test('shuffled node and edge order gives an identical result, trace included', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const inp = inputsFor(g, rng);
    const base = allocate(g, inp);
    for (let k = 0; k < 3; k++) assert.deepEqual(allocate(shuffledGraph(rng, g), inp), base);
  });
});

test('cycles are always rejected, with a real cycle path', () => {
  forAll(RUNS, (rng) => {
    const k = rng.int(2, 6);
    const ring = Array.from({ length: k }, (_, i) => `r${i}`);
    const nodes = [{ id: 's', type: 'source', amount: 100n }, { id: 'z', type: 'sink' }, ...ring.map((id) => ({ id, type: 'bucket' }))];
    const edges = [{ from: 's', to: ring[0], mode: 'remainder' }, { from: ring[k - 1], to: 'z', mode: 'remainder', tier: 1 }];
    for (let i = 0; i < k; i++) edges.push({ from: ring[i], to: ring[(i + 1) % k], mode: 'remainder' });
    const g = { nodes: rng.shuffle(nodes), edges: rng.shuffle(edges) };
    const v = validateGraph(g);
    assert.equal(v.ok, false);
    const err = v.errors.find((x) => x.code === 'CYCLE');
    assert.ok(err, 'CYCLE reported');
    const c = err.cycle;
    assert.equal(c[0], c[c.length - 1]);
    assert.equal(c.length, k + 1);
    for (let i = 0; i + 1 < c.length; i++) assert.ok(edges.some((e) => e.from === c[i] && e.to === c[i + 1]), `${c[i]}->${c[i + 1]} is a real edge`);
    assert.throws(() => allocate(g), (e) => e instanceof FlowLedgerError && e.code === 'CYCLE');
    assert.deepEqual(validateGraph({ nodes: rng.shuffle(nodes), edges: rng.shuffle(edges) }).errors.find((x) => x.code === 'CYCLE').cycle, c);
  });
});

test('a random forward graph plus any back edge between buckets is a cycle', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng, { maxNodes: 9 });
    const fwd = g.edges.filter((e) => g.nodes.find((n) => n.id === e.from).type === 'bucket' && g.nodes.find((n) => n.id === e.to).type === 'bucket');
    if (!fwd.length) return;
    const e = rng.pick(fwd);
    const bad = { nodes: g.nodes, edges: [...g.edges, { id: 'back', from: e.to, to: e.from, mode: 'remainder' }] };
    const err = validateGraph(bad).errors.find((x) => x.code === 'CYCLE');
    assert.ok(err);
  });
});

test('zero inflow: every amount is zero', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const inp = Object.fromEntries(g.nodes.filter((n) => n.type === 'source').map((n) => [n.id, 0n]));
    const r = allocate(g, inp);
    assert.equal(r.unallocated, 0n);
    assert.ok(Object.values(r.sinks).every((v) => v === 0n));
    assert.ok(Object.values(r.edges).every((e) => e.amount === 0n));
    assert.ok(Object.values(r.nodes).every((x) => Object.values(x).every((v) => v === 0n)));
  });
});

test('tiny amounts (1 to 5 minor units): leftover paise are never lost or invented', () => {
  forAll(RUNS, (rng) => {
    const k = rng.int(2, 7);
    const nodes = [{ id: 's', type: 'source' }, ...Array.from({ length: k }, (_, i) => ({ id: `t${i}`, type: 'sink' }))];
    const bpsLeft = 10000;
    let left = bpsLeft;
    const edges = nodes.slice(1).map((n, i) => {
      if (rng.chance(0.5)) { const b = Math.min(left, rng.pick([3333, 3334, 1, 5000, 9999])); left -= b; return { from: 's', to: n.id, mode: 'percent', bps: b }; }
      return { from: 's', to: n.id, mode: 'remainder', tier: 1 };
    });
    const amount = BigInt(rng.int(1, 5));
    const r = allocate({ nodes, edges }, { s: amount });
    assert.equal(sum(Object.values(r.sinks)) + r.unallocated, amount);
    // percent edges never get more than ceil(share)
    for (const e of edges) if (e.mode === 'percent') assert.ok(r.edges[`s>${e.to}`].amount <= (amount * BigInt(e.bps) + 9999n) / 10000n);
  });
});

test('equal split with a remainder: shares differ by at most 1 and the extra goes to the smallest ids', () => {
  forAll(RUNS, (rng) => {
    const k = rng.int(2, 8);
    const ids = rng.shuffle(Array.from({ length: k }, (_, i) => `t${i}`));
    const nodes = [{ id: 's', type: 'source' }, ...ids.map((id) => ({ id, type: 'sink' }))];
    const edges = ids.map((id) => ({ from: 's', to: id, mode: 'remainder' }));
    const amount = BigInt(rng.int(0, 1000));
    const r = allocate({ nodes, edges }, { s: amount });
    const vals = Object.entries(r.sinks).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
    assert.equal(sum(vals), amount);
    assert.ok(vals[0] - vals[vals.length - 1] <= 1n && vals[0] >= vals[vals.length - 1]);
    for (let i = 1; i < vals.length; i++) assert.ok(vals[i - 1] >= vals[i]);
  });
});

test('spill chains: overflow walks the chain and nothing is lost', () => {
  forAll(RUNS, (rng) => {
    const k = rng.int(2, 7);
    const caps = Array.from({ length: k }, () => BigInt(rng.int(0, 50)));
    const nodes = [{ id: 's', type: 'source' }];
    const ids = Array.from({ length: k + 1 }, (_, i) => `c${i}`);
    for (let i = 0; i <= k; i++) nodes.push(i < k ? { id: ids[i], type: 'sink', cap: caps[i], spillTo: ids[i + 1] } : { id: ids[i], type: 'sink' });
    const amount = BigInt(rng.int(0, 300));
    const r = allocate({ nodes: rng.shuffle(nodes), edges: [{ from: 's', to: 'c0', mode: 'remainder' }] }, { s: amount });
    let rest = amount;
    for (let i = 0; i < k; i++) { const take = rest < caps[i] ? rest : caps[i]; assert.equal(r.sinks[ids[i]], take, `link ${i}`); rest -= take; }
    assert.equal(r.sinks[ids[k]], rest);
    assert.equal(r.unallocated, 0n);
  });
});

test('gate boundary: open iff accepted inflow >= minInflow', () => {
  forAll(RUNS, (rng) => {
    const T = BigInt(rng.int(1, 5000));
    const g = { nodes: [{ id: 's', type: 'source' }, { id: 'a', type: 'sink' }, { id: 'b', type: 'sink' }], edges: [{ from: 's', to: 'a', mode: 'fixed', amount: 1n, gate: { minInflow: T } }, { from: 's', to: 'b', mode: 'remainder', tier: 1 }] };
    for (const [inflow, open] of [[T - 1n, false], [T, true], [T + 1n, true]]) {
      const r = allocate(g, { s: inflow });
      assert.equal(r.edges['s>a'].status === 'moved', open, `T=${T} in=${inflow}`);
      assert.equal(r.sinks.a, open ? 1n : 0n);
      assert.equal(r.sinks.a + r.sinks.b, inflow);
    }
  });
});

test('trace agrees with the result', () => {
  forAll(RUNS, (rng) => {
    const g = randomGraph(rng);
    const r = allocate(g, inputsFor(g, rng));
    const moved = new Map();
    for (const t of r.trace) if (t.kind === 'edge' && t.edge) moved.set(t.edge, (moved.get(t.edge) ?? 0n) + t.amount);
    for (const [id, e] of Object.entries(r.edges)) assert.equal(moved.get(id) ?? 0n, e.amount, `trace for ${id}`);
    assert.deepEqual(r.trace.map((t) => t.n), r.trace.map((_, i) => i + 1));
  });
});
