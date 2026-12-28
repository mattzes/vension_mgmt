// The migration chain is complete and current: v1 -> v2 -> ... -> SCHEMA_VERSION gives exactly the shape
// the app and firestore.rules expect, and every place that names the latest version agrees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { transformV1 } from './transform.mjs';
import { applyChain, checkHousehold, MIGRATIONS } from './chain.mjs';
import { COLORS } from './animal-color.mjs';

const read = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const SCHEMA_VERSION = Number(read('src/lib/schema.ts').match(/export const SCHEMA_VERSION = (\d+);/)[1]);
const APP_COLORS = [...read('src/lib/animalColors.ts').matchAll(/^ {2}(\w+): \{ label:/gm)].map(m => m[1]);
const RULES = read('firestore.rules');

const ts = (seconds = 1730000000) => ({ __type: 'timestamp', seconds, nanoseconds: 0 });
const doc = (id, data) => ({ id, data, createTime: '2024-11-07T23:01:53.263Z', updateTime: '2024-11-07T23:01:53.263Z' });
const item = (id, o = {}) =>
  doc(id, { freezerId: 'f1', drawerNumber: 1, animal: 'Reh', animalPart: 'Keule', weight: 500, count: 2, date: ts(), reservedFor: '', userId: 'uidA', ...o });
const v1 = {
  freezer: [doc('f1', { name: 'Truhe', drawerCount: 7, userId: 'uidA' })],
  animalParts: [doc('a1', { name: 'Reh', parts: { Keule: 18.5 }, userId: 'uidA' })],
  item: [
    item('i1'),
    item('i2', { reservedFor: ' Opa ', count: 3 }),
    item('i3', { drawerNumber: 'Nicht Zugewiesen', unit: 'count', weight: '', animal: 'Rotwild', animalPart: 'Wurst' }),
  ],
};

test('migrations are contiguous from 2 up to SCHEMA_VERSION', () => {
  assert.equal(MIGRATIONS[0].from, 2);
  MIGRATIONS.forEach((m, i) => {
    assert.equal(m.to, m.from + 1, m.name);
    if (i > 0) assert.equal(m.from, MIGRATIONS[i - 1].to, m.name);
  });
  assert.equal(MIGRATIONS.at(-1).to, SCHEMA_VERSION, 'add the new migration to chain.mjs');
  for (const m of MIGRATIONS) {
    const script = `scripts/migrate-v${m.to}-${m.name}.mjs`;
    assert.ok(existsSync(new URL(`../../${script}`, import.meta.url)), `${script} missing`);
  }
});

test('rules, app and migration agree on the latest version and the colours', () => {
  assert.match(RULES, new RegExp(`schemaVersion == ${SCHEMA_VERSION}\\b`), 'firestore.rules: new households must use SCHEMA_VERSION');
  assert.deepEqual(APP_COLORS, COLORS);
  const rulesColors = RULES.match(/d\.color in \[([^\]]+)\]/)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  assert.deepEqual(rulesColors, COLORS);
});

test('a v1 household migrates through the whole chain into the current shape', () => {
  const { households, report } = transformV1(v1, { now: '2026-12-23T00:00:00.000Z' });
  assert.deepEqual(report.errors, []);
  const { household, errors } = applyChain(households[0]);
  assert.deepEqual(errors, []);
  assert.deepEqual(checkHousehold(household, { colors: COLORS, schemaVersion: SCHEMA_VERSION }), []);
  const byId = Object.fromEntries(household.items.map(i => [i.id, i.doc]));
  assert.deepEqual(byId.i1.reservations, []);
  assert.deepEqual(byId.i2.reservations, [{ name: 'Opa', count: 3 }]);
  assert.equal('reservedFor' in byId.i2, false);
  assert.equal(byId.i3.private, false);
  assert.equal(byId.i3.drawer, null);
  assert.ok(household.animals.every(a => a.doc.color === null));
});

test('the chain refuses a household that skipped a step, and the check catches old shapes', () => {
  const { households } = transformV1(v1, { now: '2026-12-23T00:00:00.000Z' });
  const skipped = { ...households[0], doc: { ...households[0].doc, schemaVersion: 3 } };
  assert.ok(applyChain(skipped).errors.length);
  assert.ok(checkHousehold(households[0], { colors: COLORS, schemaVersion: SCHEMA_VERSION }).length);
});
