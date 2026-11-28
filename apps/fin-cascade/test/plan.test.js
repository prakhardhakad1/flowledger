import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../js/presets.js';
import { analyze, checkPlan, draftToPlan, planToDraft, gstPart, compilePlan } from '../js/plan.js';

const clone = (x) => structuredClone(x);

test('all presets are valid with no warnings', () => {
  assert.equal(PRESETS.length, 3);
  for (const p of PRESETS) {
    const a = analyze(p.plan);
    assert.deepEqual(a.issues, [], p.id);
    assert.deepEqual(a.warnings, [], p.id);
    assert.ok(a.plan, p.id);
    assert.match(p.payout, /^\d+$/);
  }
});

test('draft <-> canonical round trip is lossless', () => {
  for (const p of PRESETS) {
    const { plan, issues } = draftToPlan(planToDraft(p.plan));
    assert.deepEqual(issues, []);
    assert.deepEqual(plan, p.plan);
  }
});

test('draft reports unreadable fields by rule and field', () => {
  const d = planToDraft(PRESETS[0].plan);
  d.rules[0].pct = 'abc';
  d.rules[1].amount = '1.234';
  d.rules[2].label = '  ';
  d.rules[3].step = '0';
  const { plan, issues } = draftToPlan(d);
  assert.equal(plan, null);
  assert.deepEqual(issues.map((i) => [i.ruleId, i.field]), [['r-tax', 'pct'], ['r-rent', 'amount'], ['r-internet', 'label'], ['r-emi', 'step']]);
});

test('checkPlan rejects bad JSON shapes without throwing', () => {
  const ok = clone(PRESETS[0].plan);
  const cases = [null, [], 'x', { ...ok, version: 2 }, { ...ok, rules: 'no' },
    { ...ok, rules: [{ ...ok.rules[0], bps: 1.5 }] },
    { ...ok, rules: [{ ...ok.rules[0], id: 'income' }] },
    { ...ok, rules: [ok.rules[0], ok.rules[0]] },
    { ...ok, rules: [{ ...ok.rules[1], amount: '12.5' }] },
    { ...ok, rules: [{ ...ok.rules[0], kind: 'rich' }] }];
  for (const c of cases) assert.equal(checkPlan(c).plan, null, JSON.stringify(c)?.slice(0, 60));
});

test('core errors come back with bucket names, mapped to the rule', () => {
  const p = clone(PRESETS[0].plan);
  p.rules.find((r) => r.id === 'r-tax').bps = 10000;
  p.rules.push({ id: 'r-extra', label: 'Extra', kind: 'other', mode: 'percent', bps: 1, step: 1 });
  let a = analyze(p);
  assert.equal(a.plan, null);
  assert.match(a.issues[0].message, /percent edges sum/);

  const q = clone(PRESETS[0].plan);
  q.rules.find((r) => r.id === 'r-sip').spillTo = 'r-emergency'; // emergency -> sip -> emergency
  q.rules.find((r) => r.id === 'r-sip').target = '100';
  a = analyze(q);
  assert.equal(a.issues[0].message.includes('SIP: index fund'), true, a.issues[0].message);
  assert.equal(a.issues[0].message.includes('r-sip'), false);

  const r = clone(PRESETS[0].plan);
  r.rules.find((x) => x.id === 'r-rent').spillTo = 'r-sip'; // no cap
  a = analyze(r);
  assert.equal(a.issues[0].ruleId, 'r-rent');
  assert.match(a.issues[0].message, /needs cap/);

  const s = clone(PRESETS[0].plan);
  s.rules.find((x) => x.id === 'r-emergency').spillTo = 'nowhere';
  assert.match(analyze(s).issues[0].message, /does not exist/);
});

test('a fill target without overflow destination is a warning, not an error', () => {
  const p = clone(PRESETS[0].plan);
  delete p.rules.find((x) => x.id === 'r-emergency').spillTo;
  const a = analyze(p);
  assert.ok(a.plan);
  assert.equal(a.warnings.length, 1);
  assert.equal(a.warnings[0].ruleId, 'r-emergency');
});

test('GST split is exact for any payout', () => {
  assert.equal(gstPart(23600000n, 1800), 3600000n);
  for (let p = 0n; p < 5000n; p += 7n) {
    const g = gstPart(p, 1800);
    assert.ok(g >= 0n && g <= p);
    assert.ok(g * 11800n <= p * 1800n && (g + 1n) * 11800n > p * 1800n, `payout ${p}`); // floor
  }
  const { inputs } = compilePlan(PRESETS[1].plan, 23600000n);
  assert.deepEqual(inputs, { income: 20000000n, gst: 3600000n });
});
