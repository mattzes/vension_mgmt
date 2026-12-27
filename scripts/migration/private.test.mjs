import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedAfter, migrateItemPrivate } from './private.mjs';

test('schema 3 item -> private: false', () => {
  assert.deepEqual(migrateItemPrivate({ count: 2, reservations: [] }), { change: { private: false } });
  assert.deepEqual(migrateItemPrivate({ count: 2, reservations: [{ name: 'Opa', count: 1 }] }), { change: { private: false } });
});

test('already migrated -> unchanged (idempotent)', () => {
  assert.deepEqual(migrateItemPrivate({ count: 2, reservations: [], private: false }), { change: null });
  assert.deepEqual(migrateItemPrivate({ count: 2, reservations: [], private: true }), { change: null });
});

test('inconsistent data is reported, not guessed', () => {
  assert.ok(migrateItemPrivate({ count: 2, reservations: [], private: 'ja' }).error);
  assert.ok(migrateItemPrivate({ count: 2, reservations: [{ name: 'A', count: 1 }], private: true }).error);
  assert.ok(migrateItemPrivate({ count: 2, reservedFor: 'A' }).error); // still schema 2
});

test('expectedAfter adds private: false and keeps every other field', () => {
  const before = { count: 2, drawer: 3, unit: 'weight', reservations: [{ name: 'Anna', count: 1 }] };
  assert.deepEqual(expectedAfter(before), { ...before, private: false });
  assert.deepEqual(expectedAfter({ count: 1, reservations: [], private: true }), { count: 1, reservations: [], private: true });
});
