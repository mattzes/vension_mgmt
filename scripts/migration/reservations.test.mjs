import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedAfter, migrateItemReservations } from './reservations.mjs';

test('reservedFor name -> one reservation for the whole entry (trimmed)', () => {
  assert.deepEqual(migrateItemReservations({ count: 3, reservedFor: '  Opa ' }), { change: { reservations: [{ name: 'Opa', count: 3 }] } });
});

test('null / empty / missing reservedFor -> no reservations', () => {
  for (const reservedFor of [null, '', '   ']) assert.deepEqual(migrateItemReservations({ count: 2, reservedFor }), { change: { reservations: [] } });
  assert.deepEqual(migrateItemReservations({ count: 2 }), { change: { reservations: [] } });
});

test('already migrated -> unchanged (idempotent)', () => {
  assert.deepEqual(migrateItemReservations({ count: 2, reservations: [{ name: 'A', count: 1 }] }), { change: null });
});

test('inconsistent data is reported, not guessed', () => {
  assert.ok(migrateItemReservations({ count: 2, reservedFor: 'A', reservations: [] }).error);
  assert.ok(migrateItemReservations({ count: 2, reservedFor: 42 }).error);
  assert.ok(migrateItemReservations({ count: 0, reservedFor: 'A' }).error);
});

test('expectedAfter removes reservedFor and keeps every other field', () => {
  const before = { count: 2, drawer: 3, unit: 'weight', reservedFor: 'Anna' };
  assert.deepEqual(expectedAfter(before), { count: 2, drawer: 3, unit: 'weight', reservations: [{ name: 'Anna', count: 2 }] });
  assert.deepEqual(expectedAfter({ count: 1, reservations: [] }), { count: 1, reservations: [] });
});
