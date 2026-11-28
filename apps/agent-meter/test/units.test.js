import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCredits, fmtCredits, creditsText, tokenCost, taskCost, pctText } from '../js/units.js';

test('parseCredits is exact and strict', () => {
  assert.equal(parseCredits('1'), 1000000n);
  assert.equal(parseCredits('1,234.5'), 1234500000n);
  assert.equal(parseCredits('0.000001'), 1n);
  assert.equal(parseCredits('99999999999999.999999'), 99999999999999999999n);
  for (const bad of ['', 'x', '-1', '1.0000001', '1e3', '1..2', null, undefined, 5]) assert.equal(parseCredits(bad), null, String(bad));
});

test('format round trips and truncates', () => {
  assert.equal(fmtCredits(1234567890n), '1,234.56');
  assert.equal(fmtCredits(1999999n, 2), '1.99');
  assert.equal(fmtCredits(1n, 6), '0.000001');
  assert.equal(creditsText(3000000n), '3.00');
  assert.equal(creditsText(1500001n), '1.500001');
  assert.equal(pctText(1n, 3n), '33.3');
});

test('price per 1M tokens converts exactly with ceil', () => {
  // 3.00 credits per 1M tokens = 3,000,000 micro per 1M tokens = 3 micro per token
  assert.equal(tokenCost(1n, 3000000n), 3n);
  assert.equal(tokenCost(1000000n, 3000000n), 3000000n);
  assert.equal(tokenCost(1n, 150000n), 1n); // 0.15 micro rounds up to 1
  assert.equal(tokenCost(0n, 150000n), 0n);
  assert.equal(tokenCost(7n, 150000n), 2n); // 1.05 -> 2
  assert.equal(tokenCost(10n ** 12n, 15000000n), 15n * 10n ** 12n);
  const m = { inPerM: 3000000n, outPerM: 15000000n };
  assert.equal(taskCost({ inTokens: 100000n, outTokens: 10000n }, m), 300000n + 150000n);
});
