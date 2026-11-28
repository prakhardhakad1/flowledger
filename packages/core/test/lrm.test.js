import { test } from 'node:test';
import assert from 'node:assert/strict';
import { largestRemainder } from '../src/index.js';

const sum = (a) => a.reduce((x, y) => x + y, 0n);

test('1 paisa across three equal shares goes to the smallest key', () => {
  const r = largestRemainder(1n, [1n, 1n, 1n], 3n, ['c', 'a', 'b'], 1n);
  assert.deepEqual(r, [0n, 1n, 0n]);
});

test('100 paise at 33.33% x3 -> 99 hands out 99, no invented paisa', () => {
  const r = largestRemainder(100n, [3333n, 3333n, 3333n], 10000n, ['a', 'b', 'c']);
  assert.equal(sum(r), 99n);
});

test('100 split 1/3 each (remainder mode): extra unit goes by key', () => {
  assert.deepEqual(largestRemainder(100n, [1n, 1n, 1n], 3n, ['b', 'c', 'a'], 100n), [33n, 33n, 34n]);
});

test('larger remainder wins before key', () => {
  // 10 * 3333/10000 = 3.333, 10 * 6667/10000 = 6.667 -> total 10, floors 3+6=9, leftover goes to the .667
  assert.deepEqual(largestRemainder(10n, [3333n, 6667n], 10000n, ['a', 'b']), [3n, 7n]);
});

test('zero base and zero weights', () => {
  assert.deepEqual(largestRemainder(0n, [5000n, 5000n], 10000n, ['a', 'b']), [0n, 0n]);
  assert.deepEqual(largestRemainder(50n, [0n, 0n], 10000n, ['a', 'b']), [0n, 0n]);
});

test('input order does not change who gets the unit (keys decide)', () => {
  const a = largestRemainder(1n, [5000n, 5000n], 10000n, ['x', 'y']);
  const b = largestRemainder(1n, [5000n, 5000n], 10000n, ['y', 'x']);
  assert.deepEqual(a, [1n, 0n]);
  assert.deepEqual(b, [0n, 1n]);
});
