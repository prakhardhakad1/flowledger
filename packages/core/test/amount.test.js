import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, formatAmount, formatINR, formatCredits, FlowLedgerError } from '../src/index.js';

test('parseAmount accepts bigint, safe ints and digit strings', () => {
  assert.equal(parseAmount(5n), 5n);
  assert.equal(parseAmount(7), 7n);
  assert.equal(parseAmount('123456789012345678901234567890'), 123456789012345678901234567890n);
  assert.equal(parseAmount('0'), 0n);
});

test('parseAmount rejects floats, negatives, junk', () => {
  for (const bad of [1.5, -1, -1n, '1.5', '-3', '', ' 1', '1e3', NaN, Infinity, null, undefined, {}, 2 ** 60]) {
    assert.throws(() => parseAmount(bad), (e) => e instanceof FlowLedgerError && e.code === 'BAD_AMOUNT', String(bad));
  }
});

test('INR lakh grouping', () => {
  assert.equal(formatINR(123456789n), '\u20B912,34,567.89');
  assert.equal(formatINR(0n), '\u20B90.00');
  assert.equal(formatINR(5n), '\u20B90.05');
  assert.equal(formatINR(99999n), '\u20B9999.99');
  assert.equal(formatINR(100000n), '\u20B91,000.00');
  assert.equal(formatINR(10000000n), '\u20B91,00,000.00');
  assert.equal(formatINR(1000000000000n), '\u20B910,00,00,00,000.00');
});

test('western grouping, zero decimals, negatives, credits', () => {
  assert.equal(formatAmount(123456789n), '1,234,567.89');
  assert.equal(formatAmount(1234567n, { decimals: 0 }), '1,234,567');
  assert.equal(formatAmount(-250n), '-2.50');
  assert.equal(formatAmount(1234567n, { decimals: 2, grouping: 'indian', sep: ' ', dot: ',' }), '12 345,67');
  assert.equal(formatCredits(1500000n), '1.500000');
  assert.equal(formatCredits(1234500000n), '1,234.500000');
  assert.equal(formatAmount(10n ** 30n), '10' + ',000'.repeat(9) + '.00');
});
