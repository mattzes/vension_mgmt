// Run: node --test scripts/migration/
// Fixtures mirror the edge cases found in the production backup of 2026-12-23.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transformV1, householdIdFor, slugify, itemValueCents, NO_OWNER } from './transform.mjs';

const ts = (seconds = 1730000000) => ({ __type: 'timestamp', seconds, nanoseconds: 0 });
const doc = (id, data, createTime = '2024-11-07T23:01:53.263Z') => ({ id, data, createTime, updateTime: createTime });
const item = (id, overrides = {}) =>
  doc(id, {
    freezerId: 'f1',
    drawerNumber: 1,
    animal: 'Reh',
    animalPart: 'Keule',
    weight: 500,
    count: 1,
    date: ts(),
    reservedFor: '',
    userId: 'uidA',
    ...overrides,
  });
const base = (items, extra = {}) => ({
  freezer: [doc('f1', { name: 'Truhe', drawerCount: 7, userId: 'uidA' })],
  animalParts: [doc('a1', { name: 'Reh', parts: { Keule: 18.5, 'Wurst 5': 0 }, userId: 'uidA' })],
  item: items,
  ...extra,
});
const NOW = '2026-12-23T00:00:00.000Z';

test('one household per owner, IDs kept, owner is only member', () => {
  const { households, users, report } = transformV1(base([item('i1')]), { now: NOW });
  assert.deepEqual(report.errors, []);
  assert.equal(households.length, 1);
  const h = households[0];
  assert.equal(h.id, householdIdFor('uidA'));
  assert.deepEqual(h.doc.memberIds, ['uidA']);
  assert.equal(h.doc.ownerId, 'uidA');
  assert.equal(h.freezers[0].id, 'f1');
  assert.equal(h.items[0].id, 'i1');
  assert.deepEqual(users, { uidA: [h.id] });
});

test('household IDs are deterministic', () => {
  assert.equal(householdIdFor('x'), householdIdFor('x'));
  assert.notEqual(householdIdFor('x'), householdIdFor('y'));
});

test('owner map moves ownership but keeps the household id of the v1 owner', () => {
  const { households, users } = transformV1(base([item('i1')]), { ownerMap: { uidA: 'devUid' }, now: NOW });
  assert.equal(households[0].id, householdIdFor('uidA'));
  assert.equal(households[0].doc.ownerId, 'devUid');
  assert.equal(households[0].items[0].doc.createdBy, 'devUid');
  assert.deepEqual(users, { devUid: [householdIdFor('uidA')] });
});

test('prices become integer cents, 0 stays 0', () => {
  const { households } = transformV1(base([]), { now: NOW });
  const reh = households[0].animals.find(a => a.doc.name === 'Reh');
  assert.equal(reh.id, 'reh');
  assert.deepEqual(reh.doc.parts.keule, { name: 'Keule', priceCents: 1850 });
  assert.deepEqual(reh.doc.parts['wurst-5'], { name: 'Wurst 5', priceCents: 0 });
});

test('drawer: number kept, "Nicht zugewiesen" -> null', () => {
  const { households, report } = transformV1(base([item('i1', { drawerNumber: 3 }), item('i2', { drawerNumber: 'Nicht zugewiesen' }), item('i3', { drawerNumber: 'Nicht Zugewiesen' })]), { now: NOW });
  assert.deepEqual(report.errors, []);
  assert.deepEqual(households[0].items.map(i => i.doc.drawer), [3, null, null]);
});

test('unit: missing -> weight, count kept; empty weight string -> null', () => {
  const { households, report } = transformV1(
    base([item('i1', { unit: undefined }), item('i2', { unit: 'count', weight: '', count: 12 }), item('i3', { unit: 'count', weight: 500, count: 10 })]),
    { now: NOW }
  );
  assert.deepEqual(report.errors, []);
  const [a, b, c] = households[0].items.map(i => i.doc);
  assert.equal(a.unit, 'weight');
  assert.equal(a.weightPerPackageG, 500);
  assert.equal(b.unit, 'count');
  assert.equal(b.weightPerPackageG, null);
  assert.equal(b.count, 12);
  // weight of a count item is kept (lossless), even though the value ignores it
  assert.equal(c.weightPerPackageG, 500);
});

test('date kept exactly, reservedFor "" -> null, names resolved to ids', () => {
  const { households } = transformV1(base([item('i1', { date: ts(1700000123), reservedFor: '  Opa ' })]), { now: NOW });
  const i = households[0].items[0].doc;
  assert.deepEqual(i.frozenAt, ts(1700000123));
  assert.equal(i.reservedFor, 'Opa');
  assert.equal(i.animalId, 'reh');
  assert.equal(i.partId, 'keule');
  const j = transformV1(base([item('i1')]), { now: NOW }).households[0].items[0].doc;
  assert.equal(j.reservedFor, null);
});

test('anonymize replaces reservedFor consistently', () => {
  const { households } = transformV1(base([item('i1', { reservedFor: 'Anna' }), item('i2', { reservedFor: 'Bob' }), item('i3', { reservedFor: 'Anna' })]), { anonymize: true, now: NOW });
  assert.deepEqual(households[0].items.map(i => i.doc.reservedFor), ['Person 1', 'Person 2', 'Person 1']);
  assert.equal(households[0].doc.migratedFrom.anonymized, true);
});

test('item with unpriced part creates the part with priceCents null and warns', () => {
  const { households, report } = transformV1(base([item('i1', { animal: 'Hirsch', animalPart: 'Lauf' })]), { now: NOW });
  assert.deepEqual(report.errors, []);
  const hirsch = households[0].animals.find(a => a.id === 'hirsch');
  assert.deepEqual(hirsch.doc.parts.lauf, { name: 'Lauf', priceCents: null });
  assert.equal(report.warnings.length, 1);
});

test('empty animalParts doc is skipped and reported', () => {
  const v1 = base([], { animalParts: [doc('a1', { name: 'Reh', parts: { Keule: 1 }, userId: 'uidA' }), doc('empty', {})] });
  const { report } = transformV1(v1, { now: NOW });
  assert.equal(report.skipped.length, 1);
  assert.deepEqual(report.errors, []);
});

test('docs without owner are an error unless mapped', () => {
  const v1 = base([], { freezer: [doc('f1', { name: 'T', drawerCount: 2, userId: 'uidA' }), doc('f2', { name: 'X', drawerCount: 1 })] });
  assert.equal(transformV1(v1, { now: NOW }).report.errors.length, 1);
  const mapped = transformV1(v1, { ownerMap: { [NO_OWNER]: 'uidA' }, now: NOW });
  assert.deepEqual(mapped.report.errors, []);
  assert.equal(mapped.households.length, 2);
});

test('separate owners stay separate', () => {
  const v1 = {
    freezer: [doc('f1', { name: 'A', drawerCount: 2, userId: 'uidA' }), doc('f2', { name: 'B', drawerCount: 2, userId: 'uidB' })],
    animalParts: [doc('a1', { name: 'Reh', parts: { Keule: 10 }, userId: 'uidA' }), doc('a2', { name: 'Reh', parts: { Keule: 20 }, userId: 'uidB' })],
    item: [item('i1'), item('i2', { freezerId: 'f2', userId: 'uidB' })],
  };
  const { households, report } = transformV1(v1, { now: NOW });
  assert.deepEqual(report.errors, []);
  assert.equal(households.length, 2);
  const prices = households.map(h => h.animals[0].doc.parts.keule.priceCents).sort();
  assert.deepEqual(prices, [1000, 2000]);
  assert.deepEqual(households.map(h => h.items.map(i => i.id)).sort(), [['i1'], ['i2']]);
});

test('errors: unknown fields, invalid count, orphan freezer, conflicting duplicate prices', () => {
  const v1 = base([item('i1', { foo: 1 }), item('i2', { count: 'viele' }), item('i3', { freezerId: 'nope' })], {
    animalParts: [doc('a1', { name: 'Reh', parts: { Keule: 10 }, userId: 'uidA' }), doc('a2', { name: 'Reh', parts: { Keule: 11 }, userId: 'uidA' })],
  });
  const msgs = transformV1(v1, { now: NOW }).report.errors.map(e => e.msg);
  assert.ok(msgs.includes('item has unknown fields'));
  assert.ok(msgs.includes('invalid count'));
  assert.ok(msgs.includes('item references a freezer that does not exist for this owner'));
  assert.ok(msgs.includes('conflicting prices for the same animal part'));
});

test('slug collisions get suffixes deterministically', () => {
  const v1 = base([], { animalParts: [doc('a1', { name: 'Reh', parts: { 'Wurst 5': 1, 'wurst-5': 2 }, userId: 'uidA' })] });
  const parts = transformV1(v1, { now: NOW }).households[0].animals[0].doc.parts;
  assert.deepEqual(Object.keys(parts).sort(), ['wurst-5', 'wurst-5-2']);
  assert.equal(slugify('Rücken & Keule'), 'ruecken-keule');
});

test('itemValueCents: weight x count, count items per piece, null price', () => {
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: 500, count: 3 }, 1850), 2775);
  assert.equal(itemValueCents({ unit: 'count', weightPerPackageG: null, count: 12 }, 250), 3000);
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: 500, count: 1 }, 0), 0);
  assert.equal(itemValueCents({ unit: 'weight', weightPerPackageG: 500, count: 1 }, null), null);
});
