// The full migration chain after v1 -> v2, as pure functions, plus a check of the result against the
// current document shape (mirrors validItem / validAnimal / validFreezer in firestore.rules).
// Used by chain.test.mjs and scripts/check-migration-chain.mjs to prove that a v2 household from
// transform.mjs ends up exactly in the shape the app and the rules expect today.
import * as reservations from './reservations.mjs';
import * as priv from './private.mjs';
import * as removals from './removals.mjs';
import * as animalColor from './animal-color.mjs';

// In order. Add every new migration here; chain.test.mjs fails if the last `to` is not SCHEMA_VERSION.
export const MIGRATIONS = [
  { name: 'reservations', collection: 'items', from: reservations.FROM_VERSION, to: reservations.TO_VERSION, migrate: reservations.migrateItemReservations, expectedAfter: reservations.expectedAfter },
  { name: 'private', collection: 'items', from: priv.FROM_VERSION, to: priv.TO_VERSION, migrate: priv.migrateItemPrivate, expectedAfter: priv.expectedAfter },
  { name: 'removals', collection: 'items', from: removals.FROM_VERSION, to: removals.TO_VERSION, migrate: removals.migrateItemForRemovals, expectedAfter: removals.expectedAfter },
  { name: 'animal-color', collection: 'animals', from: animalColor.FROM_VERSION, to: animalColor.TO_VERSION, migrate: animalColor.migrateAnimalColor, expectedAfter: animalColor.expectedAfter },
];

// household = { doc, freezers, animals, items } as produced by transformV1 (docs as { id, doc }).
// Returns the migrated copy and the errors the scripts would refuse to run with.
export const applyChain = household => {
  let h = structuredClone(household);
  const errors = [];
  for (const m of MIGRATIONS) {
    if (h.doc.schemaVersion !== m.from) { errors.push(`${m.name}: household on ${h.doc.schemaVersion}, expected ${m.from}`); break; }
    h = {
      ...h,
      [m.collection]: h[m.collection].map(d => {
        const { error } = m.migrate(d.doc);
        if (error) errors.push(`${m.name} ${m.collection}/${d.id}: ${error}`);
        return { id: d.id, doc: m.expectedAfter(d.doc) };
      }),
      doc: { ...h.doc, schemaVersion: m.to },
    };
  }
  return { household: h, errors };
};

const isTs = v => v?.__type === 'timestamp' || v instanceof Date;
const isName = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 60;
const onlyKeys = (d, keys) => Object.keys(d).filter(k => !keys.includes(k));

export const checkItem = d => {
  const p = [];
  const extra = onlyKeys(d, ['freezerId', 'drawer', 'animalId', 'partId', 'unit', 'weightPerPackageG', 'count', 'frozenAt', 'reservations', 'private', 'createdAt', 'updatedAt', 'createdBy']);
  if (extra.length) p.push(`unknown fields ${extra}`);
  for (const k of ['freezerId', 'animalId', 'partId']) if (typeof d[k] !== 'string') p.push(`${k} not a string`);
  if (d.drawer != null && !(Number.isInteger(d.drawer) && d.drawer >= 1 && d.drawer <= 50)) p.push(`drawer ${d.drawer}`);
  if (!['weight', 'count'].includes(d.unit)) p.push(`unit ${d.unit}`);
  if (d.weightPerPackageG != null && !(typeof d.weightPerPackageG === 'number' && d.weightPerPackageG >= 0)) p.push('weightPerPackageG');
  if (!(Number.isInteger(d.count) && d.count >= 0 && d.count <= 10000)) p.push(`count ${d.count}`);
  if (!isTs(d.frozenAt)) p.push('frozenAt not a timestamp');
  if (!Array.isArray(d.reservations) || d.reservations.length > 20) p.push('reservations not a list');
  else {
    if (d.reservations.some(r => !isName(r.name) || !Number.isInteger(r.count) || r.count < 1)) p.push('invalid reservation');
    if (d.reservations.reduce((n, r) => n + r.count, 0) > d.count) p.push('more reserved than count');
  }
  if (typeof d.private !== 'boolean') p.push('private not a boolean');
  else if (d.private && d.reservations?.length) p.push('private item with reservations');
  return p;
};

export const checkAnimal = (d, colors) => {
  const p = [];
  const extra = onlyKeys(d, ['name', 'color', 'parts', 'updatedAt']);
  if (extra.length) p.push(`unknown fields ${extra}`);
  if (!isName(d.name)) p.push('name');
  if (!('color' in d) || !(d.color === null || colors.includes(d.color))) p.push(`color ${d.color}`);
  if (typeof d.parts !== 'object' || d.parts === null || Object.keys(d.parts).length > 100) p.push('parts');
  return p;
};

export const checkFreezer = d => {
  const p = [];
  const extra = onlyKeys(d, ['name', 'drawerCount', 'sortOrder', 'createdAt', 'updatedAt']);
  if (extra.length) p.push(`unknown fields ${extra}`);
  if (!isName(d.name)) p.push('name');
  if (!(Number.isInteger(d.drawerCount) && d.drawerCount >= 0 && d.drawerCount <= 50)) p.push(`drawerCount ${d.drawerCount}`);
  if (!Number.isInteger(d.sortOrder ?? 0)) p.push('sortOrder');
  return p;
};

// All problems of a migrated household, as "collection/id: problem" strings.
export const checkHousehold = (h, { colors, schemaVersion }) => [
  ...(h.doc.schemaVersion === schemaVersion ? [] : [`household on schema ${h.doc.schemaVersion}, app expects ${schemaVersion}`]),
  ...h.freezers.flatMap(f => checkFreezer(f.doc).map(e => `freezers/${f.id}: ${e}`)),
  ...h.animals.flatMap(a => checkAnimal(a.doc, colors).map(e => `animals/${a.id}: ${e}`)),
  ...h.items.flatMap(i => checkItem(i.doc).map(e => `items/${i.id}: ${e}`)),
];
