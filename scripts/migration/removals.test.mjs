import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedAfter, migrateItemForRemovals } from './removals.mjs';

test('schema 4 items are left unchanged', () => {
  const item = { count: 2, reservations: [], private: false };
  assert.deepEqual(migrateItemForRemovals(item), { change: null });
  assert.deepEqual(expectedAfter(item), item);
});

test('items on an older shape are reported', () => {
  assert.ok(migrateItemForRemovals({ count: 2, reservations: [] }).error);
  assert.ok(migrateItemForRemovals({ count: 2, reservedFor: 'A' }).error);
});
