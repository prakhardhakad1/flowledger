import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../js/presets.js';
import { run } from '../js/engine.js';
import { simulate, incomesFor, STYLES } from '../js/sim.js';
import { coinMap } from '../js/trace.js';

const R = (n) => BigInt(n) * 100n;
const flat = (n, x) => Array.from({ length: 12 }, () => R(x ?? n));

test('every month proves exact and money is conserved over the year', () => {
  for (const p of PRESETS) {
    const incomes = incomesFor('feast', 150000).map((x) => R(x));
    const s = simulate(p.plan, incomes);
    assert.ok(s.ok, p.id);
    const sum = (f) => s.months.reduce((a, m) => a + f(m), 0n);
    const routed = sum((m) => Object.values(m.amounts).reduce((a, b) => a + b, 0n) + m.unallocated);
    assert.equal(routed, s.total);
  }
});

test('capped bucket carries its fill: emergency fund fills once, then everything overflows to the SIP', () => {
  const plan = PRESETS[0].plan; // room 15,000 in month 1
  const s = simulate(plan, flat(150000));
  assert.equal(s.months[0].amounts['r-emergency'], R(15000));
  assert.equal(s.months[1].amounts['r-emergency'], 0n);
  assert.equal(s.balances['r-emergency'], R(300000)); // 2,85,000 saved + 15,000 added, then full
  const filled = s.events.filter((e) => e.kind === 'filled');
  assert.equal(filled.length, 1);
  assert.equal(filled[0].month, 0);
  // month 2 SIP gets its share plus the whole emergency share as overflow
  assert.ok(s.months[1].amounts['r-sip'] > s.months[0].amounts['r-sip']);
});

test('month 1 of a simulation equals a single run with the same income', () => {
  const plan = PRESETS[1].plan;
  const s = simulate(plan, flat(236000));
  const v = run(plan, R(236000));
  for (const b of v.buckets) assert.equal(s.months[0].amounts[b.id], b.amount);
});

test('goal unlocks in the first month the bucket balance reaches the amount', () => {
  const plan = PRESETS[0].plan;
  const s = simulate(plan, flat(150000), { bucketId: 'r-fun', label: 'Travel fund', amount: R(100000) });
  // guilt-free spending gets 47,700 in month 1 (with overflow it grows later): 2 months is not enough, 3 is
  const bal = (i) => s.months[i].balances['r-fun'];
  assert.ok(bal(s.goalMonth) >= R(100000));
  assert.ok(s.goalMonth === 0 || s.months[s.goalMonth - 1].balances['r-fun'] < R(100000));
  assert.ok(s.events.some((e) => e.kind === 'goal' && e.month === s.goalMonth));
  const none = simulate(plan, flat(150000), { bucketId: 'r-fun', label: 'x', amount: R(99999999) });
  assert.equal(none.goalMonth, null);
});

test('a lean month reports a bills shortfall event', () => {
  const s = simulate(PRESETS[0].plan, [R(20000), ...flat(150000).slice(1)]);
  assert.ok(s.events.some((e) => e.kind === 'short' && e.month === 0));
});

test('income styles average to the requested amount (within rounding) and stay in 12 months', () => {
  for (const k of Object.keys(STYLES)) {
    const v = incomesFor(k, 100000).map(Number);
    assert.equal(v.length, 12);
    const avg = v.reduce((a, b) => a + b, 0) / 12;
    assert.ok(Math.abs(avg - 100000) < 6000, `${k} avg ${avg}`);
  }
});

test('coinMap: 100 coins follow route order and match shares', () => {
  const v = run(PRESETS[0].plan, R(150000));
  const coins = coinMap(v.checklist, R(150000), 100);
  assert.equal(coins.length, 100);
  assert.equal(coins[0].id, 'r-tax');
  const count = (id) => coins.filter((c) => c.id === id).length;
  assert.equal(count('r-tax'), 12); // 18,000 of 1,50,000
  assert.equal(coins.reduce((a, c) => a + (c.to - c.from), 0n), R(150000));
  // route order never goes backwards
  const order = v.checklist.map((c) => c.id);
  let last = -1;
  for (const c of coins) { const k = order.indexOf(c.id); assert.ok(k >= last); last = k; }
  assert.equal(coinMap([], 0n, 5)[0].label, 'Nothing');
});
