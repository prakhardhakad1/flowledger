import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRupees, parsePercent, bpsToText, paiseToText, fmt, pctOf } from '../js/money.js';

test('parseRupees is exact and strict', () => {
  assert.equal(parseRupees('1,50,000'), 15000000n);
  assert.equal(parseRupees('\u20B918000.5'), 1800050n);
  assert.equal(parseRupees('0.05'), 5n);
  assert.equal(parseRupees('99999999999999999999'), 9999999999999999999900n);
  for (const bad of ['', 'abc', '-5', '1.234', '1e3', '1..2', null, undefined]) assert.equal(parseRupees(bad), null, String(bad));
});

test('parsePercent gives basis points', () => {
  assert.equal(parsePercent('15'), 1500);
  assert.equal(parsePercent('12.5%'), 1250);
  assert.equal(parsePercent('100'), 10000);
  for (const bad of ['101', '-1', 'x', '', '1.234', '100.01']) assert.equal(parsePercent(bad), null, bad);
  assert.equal(bpsToText(1250), '12.5');
  assert.equal(bpsToText(1800), '18');
  assert.equal(bpsToText(5), '0.05');
});

test('display helpers use Indian grouping', () => {
  assert.equal(fmt(15000000n), '\u20B91,50,000');
  assert.equal(fmt(1800050n), '\u20B918,000.50');
  assert.equal(paiseToText(1800050n), '18000.50');
  assert.equal(paiseToText(1800000n), '18000');
  assert.equal(pctOf(1n, 3n), '33.3%');
  assert.equal(pctOf(5n, 0n), '0%');
});
