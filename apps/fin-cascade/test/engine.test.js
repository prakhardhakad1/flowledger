import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../js/presets.js';
import { run } from '../js/engine.js';
import { checklistText, checklistCsv, csvCell } from '../js/outputs.js';
import { exportText, importText, saveState, loadState } from '../js/storage.js';

const R = (n) => BigInt(n) * 100n;
const byId = (v, id) => v.buckets.find((b) => b.id === id);

test('designer preset at Rs 1,50,000: exact numbers and overflow', () => {
  const v = run(PRESETS[0].plan, R(150000));
  assert.equal(byId(v, 'r-tax').amount, R(18000));
  assert.equal(byId(v, 'r-rent').amount, R(18000));
  const em = byId(v, 'r-emergency');
  assert.equal(em.accepted, R(15000)); // room = 3,00,000 - 2,85,000
  assert.equal(em.excess, R(11500));
  assert.equal(em.full, true);
  assert.equal(em.fillPct, 100);
  assert.equal(byId(v, 'r-sip').amount, R(31800) + R(11500));
  assert.equal(byId(v, 'r-sip').spillIn, R(11500));
  assert.equal(byId(v, 'r-fun').amount, R(47700));
  assert.equal(v.impact.overflow, R(11500));
  assert.equal(v.impact.locked, R(18000));
  assert.ok(v.proof.ok);
});

test('overflow disappears at a small payout', () => {
  const v = run(PRESETS[0].plan, R(60000));
  assert.equal(byId(v, 'r-emergency').excess, 0n);
  assert.equal(v.impact.overflow, 0n);
  assert.ok(v.proof.ok);
});

test('proof holds for every preset at awkward payouts (paise, tiny, zero, huge)', () => {
  const payouts = [0n, 1n, 2n, 3n, 99n, 100n, 12345n, 9999999n, 15000001n, R(1000000) + 77n, 10n ** 14n + 1n];
  let seed = 12345;
  for (let i = 0; i < 60; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; payouts.push(BigInt(seed) * 7n); }
  for (const p of PRESETS) for (const amt of payouts) {
    const v = run(p.plan, amt);
    assert.ok(v.proof.ok, `${p.id} ${amt}`);
    assert.equal(v.proof.sinks + v.proof.unallocated, amt);
    assert.equal(v.checklist.reduce((a, c) => a + c.amount, 0n), amt, `${p.id} checklist ${amt}`);
  }
});

test('GST preset sets GST aside first', () => {
  const v = run(PRESETS[1].plan, R(236000));
  assert.equal(byId(v, 'gstvault').amount, R(36000));
  assert.equal(v.impact.gst, R(36000));
  assert.equal(v.impact.locked, R(36000) + R(40000)); // GST + 20% of 2,00,000
  assert.match(v.explain[0].text, /GST/);
});

test('explain sentences name the base and the shortfall', () => {
  const v = run(PRESETS[0].plan, R(150000));
  const text = v.explain.map((l) => l.text).join('\n');
  assert.match(text, /Rent took \u20B918,000 fixed/);
  assert.match(text, /Income-tax reserve took 12% of the \u20B91,50,000 left at this step: \u20B918,000/);
  assert.match(text, /Emergency fund is full .* \u20B911,500 overflowed to SIP: index fund/);
  const poor = run(PRESETS[0].plan, R(20000));
  assert.match(poor.explain.map((l) => l.text).join('\n'), /wanted .* fixed but only/);
  assert.ok(poor.impact.billsShort > 0n);
});

test('cap without a spill target leaves the money unallocated, and the proof still holds', () => {
  const plan = structuredClone(PRESETS[0].plan);
  delete plan.rules.find((r) => r.id === 'r-emergency').spillTo;
  const v = run(plan, R(150000));
  assert.equal(v.impact.unallocated, R(11500));
  assert.ok(v.proof.ok);
  assert.ok(v.explain.some((l) => /nowhere to go/.test(l.text)));
  assert.equal(v.checklist.at(-1).id, '__unallocated');
});

test('checklist text and CSV; CSV blocks formula injection', () => {
  const v = run(PRESETS[0].plan, R(150000));
  const t = checklistText(v.checklist, R(150000));
  assert.match(t, /\[ \] \u20B918,000 {2}-> {2}Rent/);
  assert.match(t, /Total \u20B91,50,000$/);
  const csv = checklistCsv(v.checklist, R(150000));
  assert.match(csv.split('\r\n')[0], /^Step,Bucket,Type/);
  assert.match(csv, /Total,,150000\.00/);
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('@x'), "'@x");
});

test('export / import round trip, bad files rejected', () => {
  const p = PRESETS[2];
  const text = exportText(p.plan, BigInt(p.payout));
  assert.equal(typeof JSON.parse(text).payout, 'string'); // BigInt travels as a string
  const r = importText(text);
  assert.ok(r.ok);
  assert.deepEqual(r.plan, p.plan);
  assert.equal(r.payout, BigInt(p.payout));
  assert.ok(importText(JSON.stringify(p.plan)).ok); // bare plan
  for (const bad of ['', '{', '[]', '{"version":1}', JSON.stringify({ ...p.plan, rules: [{ id: 'x' }] })]) assert.equal(importText(bad).ok, false, bad);
});

test('localStorage save/load, corrupt data falls back to null', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(loadState(store), null);
  assert.ok(saveState(store, PRESETS[1].plan, R(5), 'dark'));
  const s = loadState(store);
  assert.deepEqual(s.plan, PRESETS[1].plan);
  assert.equal(s.payout, R(5));
  assert.equal(s.theme, 'dark');
  mem.set('fl2:fin:plan', '{"oops');
  assert.equal(loadState(store), null);
  mem.delete('fl2:fin:plan'); // a v1 save is still read once
  mem.set('fincascade.v1', exportText(PRESETS[2].plan, R(7)));
  assert.equal(loadState(store).payout, R(7));
});
