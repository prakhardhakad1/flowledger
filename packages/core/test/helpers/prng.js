// Seeded PRNG (mulberry32) and a random graph generator for property tests.
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return {
    next, int,
    pick: (arr) => arr[int(0, arr.length - 1)],
    chance: (p) => next() < p,
    big: (max) => BigInt(int(0, Number(max))),
    shuffle(arr) { const r = arr.slice(); for (let i = r.length - 1; i > 0; i--) { const j = int(0, i); [r[i], r[j]] = [r[j], r[i]]; } return r; },
  };
}

export const BASE_SEED = process.env.SEED ? Number(process.env.SEED) : 20261129;

/**
 * Run `fn(rng, i, seed)` for `runs` seeds. On failure, print the seed.
 */
export function forAll(runs, fn) {
  for (let i = 0; i < runs; i++) {
    const seed = BASE_SEED + i;
    try { fn(makeRng(seed), i, seed); } catch (e) {
      e.message = `[property failed: SEED=${seed}] ${e.message}`;
      console.error(`property failed. Rerun with SEED=${seed}`);
      throw e;
    }
  }
}

/** Random valid DAG: node order is a topological order, edges only go forward. */
export function randomGraph(rng, { maxNodes = 9 } = {}) {
  const n = rng.int(2, maxNodes);
  const nodes = [];
  const nSources = rng.chance(0.2) && n > 3 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const type = i < nSources ? 'source' : i >= n - Math.max(1, Math.floor(n / 3)) ? 'sink' : 'bucket';
    const node = { id: `n${i}`, type };
    if (type === 'source') node.amount = BigInt(rng.pick([0, 1, 2, 3, 7, 99, 100, 101, 12345, 99999999]));
    nodes.push(node);
  }
  const edges = [];
  const taken = new Set();
  for (let i = 0; i < n; i++) {
    if (nodes[i].type === 'sink') continue;
    const targets = [];
    for (let j = Math.max(i + 1, nSources); j < n; j++) targets.push(j);
    if (!targets.length) continue;
    const k = rng.int(1, Math.min(4, targets.length));
    const chosen = rng.shuffle(targets).slice(0, k);
    const pctLeft = new Map();
    for (const j of chosen) {
      const tier = rng.int(0, 2);
      const mode = rng.pick(['fixed', 'percent', 'percent', 'remainder']);
      const e = { id: `e${i}_${j}`, from: `n${i}`, to: `n${j}`, mode, tier };
      if (mode === 'fixed') e.amount = BigInt(rng.pick([0, 1, 5, 100, 5000, 70000]));
      if (mode === 'percent') {
        const left = pctLeft.get(tier) ?? 10000;
        e.bps = Math.min(left, rng.pick([1, 3333, 3334, 5000, 2500, 10000, 700]));
        pctLeft.set(tier, left - e.bps);
      }
      if (rng.chance(0.25)) e.cap = BigInt(rng.pick([0, 1, 50, 1000, 40000]));
      if (rng.chance(0.15)) e.min = BigInt(rng.pick([1, 10, 500]));
      if (e.cap !== undefined && e.min !== undefined && e.cap < e.min) delete e.min;
      if (rng.chance(0.2)) e.gate = { minInflow: BigInt(rng.pick([0, 1, 100, 10000, 99999])) };
      if (!taken.has(e.id)) { taken.add(e.id); edges.push(e); }
    }
  }
  for (let i = nSources; i < n - 1; i++) {
    if (rng.chance(0.35)) { nodes[i].cap = BigInt(rng.pick([0, 1, 10, 500, 20000])); if (rng.chance(0.7)) nodes[i].spillTo = `n${rng.int(i + 1, n - 1)}`; }
  }
  return { nodes, edges };
}

/** Same graph with nodes and edges in random order. */
export function shuffledGraph(rng, g) {
  return { nodes: rng.shuffle(g.nodes), edges: rng.shuffle(g.edges) };
}
