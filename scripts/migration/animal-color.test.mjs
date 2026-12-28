import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedAfter, migrateAnimalColor } from './animal-color.mjs';

const animal = { name: 'Reh', parts: { k: { name: 'Keule', priceCents: 1850 } } };

test('animals without colour get color: null, nothing else changes', () => {
  assert.deepEqual(migrateAnimalColor(animal), { change: { color: null } });
  assert.deepEqual(expectedAfter(animal), { ...animal, color: null });
});

test('already migrated animals are left alone (idempotent)', () => {
  assert.deepEqual(migrateAnimalColor({ ...animal, color: null }), { change: null });
  assert.deepEqual(migrateAnimalColor({ ...animal, color: 'green' }), { change: null });
  assert.deepEqual(expectedAfter({ ...animal, color: 'green' }), { ...animal, color: 'green' });
});

test('unknown colours and broken animals are reported', () => {
  assert.ok(migrateAnimalColor({ ...animal, color: '#f00' }).error);
  assert.ok(migrateAnimalColor({ name: 'X' }).error);
});
