import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetPolicy } from '../js/presets.js';
import { makeRecord, evaluate, compareRuns, sampleRuns, loadRuns, saveRuns, MAX_RUNS } from '../js/runs.js';
import { sliceTrace, sliceText } from '../js/trace.js';
import { fmtCredits } from '../js/units.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('a saved run replays to the same numbers', () => {
  const rec = makeRecord(presetPolicy('crunch'), 'abc', 1700000000000);
  const a = evaluate(rec), b = evaluate(JSON.parse(JSON.stringify(rec)));
  assert.equal(a.sum.governedSpent, b.sum.governedSpent);
  assert.equal(a.sum.saved, b.sum.saved);
  assert.ok(a.proofOk);
});

test('evaluate returns null for an invalid policy', () => {
  const p = presetPolicy('solo'); p.budget = 'x';
  assert.equal(evaluate(makeRecord(p, '1', 1)), null);
});

test('compare: deltas are b minus a', () => {
  const [solo, , crunch] = sampleRuns().map(evaluate);
  const rows = Object.fromEntries(compareRuns(solo, crunch).map((r) => [r.key, r]));
  assert.equal(rows.spent.delta, crunch.sum.governedSpent - solo.sum.governedSpent);
  assert.equal(rows.budget.a, solo.policy.budget);
  assert.equal(compareRuns(solo, solo).every((r) => r.delta === 0n), true);
});

test('history storage keeps text only, caps at MAX_RUNS and survives corrupt data', () => {
  const s = mem();
  const many = Array.from({ length: MAX_RUNS + 5 }, (_, i) => makeRecord(presetPolicy('solo'), String(i), 1000 + i));
  assert.ok(saveRuns(s, many));
  assert.equal(loadRuns(s).length, MAX_RUNS);
  s.setItem('fl2:am:runs', '{oops');
  assert.equal(loadRuns(s), null);
  s.setItem('fl2:am:runs', JSON.stringify([{ nope: 1 }]));
  assert.deepEqual(loadRuns(s), []);
});

test('slice trace covers the spend exactly and marks the reserve', () => {
  for (const p of PRESETS) for (const seed of ['kiroween', '9']) {
    const r = evaluate(makeRecord(p.policy, seed, 1));
    const sl = sliceTrace(r.policy, r.frames);
    assert.equal(sl.length, 100);
    assert.equal(sl.reduce((a, s) => a + s.spent, 0n), r.sum.governedSpent, `${p.id} ${seed}`);
    for (const s of sl) { assert.ok(s.spent <= s.hi - s.lo); assert.equal(s.parts.reduce((a, x) => a + x.amount, 0n), s.spent); }
    assert.equal(sl.filter((s) => s.status === 'reserve').length, p.policy.reserveBps / 100);
    assert.equal(sl[0].lo, 0n); assert.equal(sl[99].hi, r.policy.budget);
  }
});

test('slice sentences name the task, pool and downgrade', () => {
  const r = evaluate(makeRecord(presetPolicy('crunch'), 'kiroween', 1));
  const sl = sliceTrace(r.policy, r.frames);
  const text = sl.map((s) => sliceText(s, r.policy, (v) => fmtCredits(v, 2)));
  assert.ok(text.some((t) => /paid for task \d+ ".+" \(.+ downgraded to the .+ pool\)/.test(t)));
  assert.ok(text.some((t) => /sits in the reserve/.test(t)));
  assert.match(text[0], /^Slice 1 of 100 \(0\.00 to /);
});
