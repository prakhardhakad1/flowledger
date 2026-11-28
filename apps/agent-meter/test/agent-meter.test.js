import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetPolicy } from '../js/presets.js';
import { parsePolicy, policyToText, routingText, exportRouting, reserveOf, sharesOf, buildGraph } from '../js/policy.js';
import { genTasks, runGoverned, runUngoverned, summarize } from '../js/sim.js';
import { runCsv, csvCell } from '../js/outputs.js';
import { allocate, stringify } from '../../../packages/core/src/index.js';

const load = (id) => { const r = parsePolicy(presetPolicy(id)); assert.deepEqual(r.errors, []); return r.policy; };
const SEEDS = ['kiroween', '7', 'abc', '0', 'zzz'];

test('all presets are valid and round-trip through JSON text', () => {
  for (const p of PRESETS) {
    const { policy, errors } = parsePolicy(p.policy);
    assert.equal(errors.length, 0, p.id);
    const again = parsePolicy(policyToText(policy));
    assert.equal(again.errors.length, 0);
    assert.equal(policyToText(again.policy), policyToText(policy));
  }
});

test('policy validation gives named errors', () => {
  const bad = (mut) => { const p = presetPolicy('solo'); mut(p); return parsePolicy(p).errors.map((e) => e.message).join(' | '); };
  assert.match(bad((p) => { p.budget = '1.5'; }), /Budget/);
  assert.match(bad((p) => { p.pools[1].bps = 9000; }), /add up to/);
  assert.match(bad((p) => { p.pools[1].model = 'gold'; }), /Coder: model "gold"/);
  assert.match(bad((p) => { p.pools[1].spillTo = 'nope'; }), /Coder: spill pool "nope"/);
  assert.match(bad((p) => { p.pools[4].id = 'coder'; }), /used twice/);
  assert.match(bad((p) => { p.pools[2].spillTo = 'coder'; }), /Spill loop: .*Coder.*Verifier|Spill loop/); // cycle from core, shown with names
  assert.match(bad((p) => { p.reserveBps = 9000; }), /Reserve/);
  assert.match(parsePolicy('{oops').errors[0].message, /Not valid JSON/);
});

test('core reserve matches own reserve and shares sum to the distributable budget', () => {
  for (const p of PRESETS) {
    const pol = load(p.id);
    const res = allocate(buildGraph(pol, {}));
    assert.equal(res.sinks.reserve, reserveOf(pol));
    const s = sharesOf(pol);
    assert.equal(Object.values(s).reduce((a, b) => a + b, 0n), pol.budget - reserveOf(pol));
  }
});

test('simulator is deterministic for a seed and differs across seeds', () => {
  const pol = load('solo');
  const a = stringify(genTasks(pol, 'kiroween')), b = stringify(genTasks(pol, 'kiroween')), c = stringify(genTasks(pol, 'other'));
  assert.equal(a, b);
  assert.notEqual(a, c);
  const f1 = runGoverned(pol, genTasks(pol, 5)), f2 = runGoverned(pol, genTasks(pol, 5));
  assert.equal(stringify(f1.map((f) => [f.spent, f.events, f.decision])), stringify(f2.map((f) => [f.spent, f.events, f.decision])));
});

test('conservation holds on every tick for every preset and seed', () => {
  for (const p of PRESETS) for (const seed of SEEDS) {
    const pol = load(p.id);
    const frames = runGoverned(pol, genTasks(pol, seed));
    assert.equal(frames.length, pol.run.tasks + 1);
    for (const f of frames) {
      const sum = Object.values(f.result.sinks).reduce((a, b) => a + b, 0n);
      assert.equal(sum + f.result.unallocated, pol.budget, `${p.id} ${seed} tick ${f.tick}`);
      assert.ok(f.proof.ok);
    }
  }
});

test('the governor never overspends, never touches the reserve, and respects hard caps', () => {
  for (const p of PRESETS) for (const seed of SEEDS) {
    const pol = load(p.id);
    const frames = runGoverned(pol, genTasks(pol, seed));
    const last = frames.at(-1);
    assert.ok(last.spentTotal <= pol.budget - reserveOf(pol), `${p.id} ${seed}`);
    for (const x of pol.pools) if (x.cap !== null) assert.ok(last.spent[x.id] <= x.cap, `${x.id} over cap`);
  }
});

test('before/after: governed completes more tasks and saves credits on the crunch preset', () => {
  const pol = load('crunch');
  for (const seed of SEEDS) {
    const t = genTasks(pol, seed), f = runGoverned(pol, t), u = runUngoverned(pol, t);
    const s = summarize(pol, f, u, t.length);
    assert.ok(s.saved > 0n);
    assert.ok(s.completed > s.ungovCompleted, seed);
    assert.ok(s.downgraded > 0);
    assert.ok(s.overspend > 0n);
    assert.ok(u.at(-1).burned <= pol.budget);
  }
});

test('a downgrade is logged by name and re-priced on the cheaper model', () => {
  const pol = load('solo');
  const t = genTasks(pol, 'kiroween'), f = runGoverned(pol, t);
  const cap = f.flatMap((x) => x.events).find((e) => e.level === 'cap');
  assert.match(cap.text, /^Coder (hit cap|used its share) at task \d+ -> downgraded to Standard \(Verifier pool\)$/);
  const d = f.find((x) => x.decision?.kind === 'downgrade');
  assert.ok(d.decision.cost < d.decision.wanted);
});

test('deferral happens only when no pool has headroom', () => {
  const p = presetPolicy('crunch'); p.budget = '3000000'; p.pools.forEach((x) => { x.cap = null; x.spillTo = null; });
  const pol = parsePolicy(p).policy;
  const f = runGoverned(pol, genTasks(pol, 1));
  assert.ok(f.some((x) => x.decision?.kind === 'defer'));
  assert.ok(f.every((x) => x.proof.ok));
});

test('routing export and CSV', () => {
  const pol = load('solo');
  const r = exportRouting(pol);
  assert.deepEqual(r.pools[1].spillOrder, [{ pool: 'verifier', model: 'standard' }, { pool: 'fallback', model: 'mini' }]);
  assert.equal(JSON.parse(routingText(pol)).budget, '32000000');
  const t = genTasks(pol, 3), f = runGoverned(pol, t), u = runUngoverned(pol, t);
  const lines = runCsv(pol, f, u).trim().split('\r\n');
  assert.equal(lines.length, t.length + 1);
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('a,b'), '"a,b"');
});
