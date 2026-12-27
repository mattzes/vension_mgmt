// Run with: npm test (node --test, native TypeScript type stripping)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemValueCents, formatQuantity, formatWeight, totalWeightG, centsToInput, toMonthInput, reservedCount, freeCount } from './format.ts';
import { parseEuroToCents } from './price.ts';

test('value: weight × count / 1000 × price per kg', () => {
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: 500, count: 3 }, 1850), 2775);
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: 500, count: 1 }, 0), 0);
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: null, count: 1 }, 1000), null);
});

test('value: count items are priced per piece × count', () => {
  assert.equal(itemValueCents({ unit: 'count', weightPerPackageG: 500, count: 10 }, 250), 2500);
});

test('value: missing price -> null', () => {
  assert.equal(itemValueCents({ unit: 'count', weightPerPackageG: null, count: 1 }, null), null);
});

test('formatting', () => {
  assert.equal(formatWeight(500), '500 g');
  assert.equal(formatWeight(1500), '1,5 kg');
  assert.equal(formatQuantity({ unit: 'weight', weightPerPackageG: 500, count: 3 }), '3 × 500 g');
  assert.equal(formatQuantity({ unit: 'weight', weightPerPackageG: 500, count: 1 }), '500 g');
  assert.equal(formatQuantity({ unit: 'count', weightPerPackageG: null, count: 12 }), '12 Stück');
  assert.equal(totalWeightG([{ unit: 'weight', weightPerPackageG: 500, count: 3 }, { unit: 'count', weightPerPackageG: 900, count: 2 }]), 1500);
  assert.equal(centsToInput(1250), '12,50');
  assert.equal(centsToInput(null), '');
  assert.equal(toMonthInput(new Date(2025, 9, 1)), '2025-10');
});

test('euro input parsing', () => {
  assert.equal(parseEuroToCents('12,50'), 1250);
  assert.equal(parseEuroToCents('12.5'), 1250);
  assert.equal(parseEuroToCents('0'), 0);
  assert.equal(parseEuroToCents(' 7 € '), 700);
  assert.equal(parseEuroToCents(''), null);
  assert.ok(Number.isNaN(parseEuroToCents('12,505')));
  assert.ok(Number.isNaN(parseEuroToCents('abc')));
});

test('reservations: reserved and free packages', () => {
  const item = { count: 5, reservations: [{ name: 'Opa', count: 2 }, { name: 'Anna', count: 1 }] };
  assert.equal(reservedCount(item), 3);
  assert.equal(freeCount(item), 2);
  assert.equal(freeCount({ count: 1, reservations: [] }), 1);
  assert.equal(freeCount({ count: 1, reservations: [{ name: 'X', count: 3 }] }), 0);
});
