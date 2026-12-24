// Pure v1 -> v2 transformation. No I/O, no firebase imports: input and output use the
// tagged JSON encoding from lib/firestore-json.mjs (timestamps as { __type: 'timestamp', ... }).
//
// v1 input:  { freezer: Doc[], item: Doc[], animalParts: Doc[] }, Doc = { id, data, createTime?, updateTime? }
// v2 output: { households: Household[], users: { [uid]: hid[] }, report }
//
// Rules (see the plan, Phase 2):
// - one household per v1 owner (userId), owner = ownerMap[userId] ?? userId
// - freezer and item doc IDs are kept; animal/part IDs are deterministic slugs
// - prices: euros -> integer cents; weights stay grams; nothing is dropped silently:
//   anything unusual goes into report.warnings, anything that would lose data into report.errors

import { createHash } from 'node:crypto';

export const NO_OWNER = '__no_owner__';
export const HOUSEHOLD_NAME = 'Mein Haushalt';

export const householdIdFor = v1Owner => 'hh_' + createHash('sha256').update(`vension-v2:${v1Owner}`).digest('hex').slice(0, 20);

export const slugify = name => {
  const s = String(name)
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'x';
};

// Deterministic unique slugs: names are processed in sorted order, collisions get -2, -3, ...
const assignIds = names => {
  const ids = new Map();
  const used = new Set();
  for (const name of [...new Set(names)].sort()) {
    const base = slugify(name);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    ids.set(name, id);
  }
  return ids;
};

const isoToTimestamp = iso => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  // ISO strings from the backup have millisecond precision
  return { __type: 'timestamp', seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6 };
};

const ownerKey = data => (typeof data.userId === 'string' && data.userId.trim() !== '' ? data.userId : NO_OWNER);

const UNASSIGNED = /^nicht\s*zugewiesen$/i;

export const transformV1 = (v1, { ownerMap = {}, anonymize = false, now = new Date().toISOString() } = {}) => {
  const report = { errors: [], warnings: [], skipped: [] };
  const err = (msg, ctx) => report.errors.push({ msg, ...ctx });
  const warn = (msg, ctx) => report.warnings.push({ msg, ...ctx });

  // ---- group by owner
  const groups = new Map();
  const group = owner => {
    if (!groups.has(owner)) groups.set(owner, { freezer: [], item: [], animalParts: [] });
    return groups.get(owner);
  };
  for (const col of ['freezer', 'item', 'animalParts']) {
    for (const doc of v1[col] ?? []) group(ownerKey(doc.data))[col].push(doc);
  }

  const households = [];
  const users = {};

  for (const [v1Owner, g] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    // Empty price docs (no name, no parts) carry no data: skip them, but say so.
    const animalDocs = g.animalParts.filter(d => {
      const empty = !d.data.name && (!d.data.parts || Object.keys(d.data.parts).length === 0);
      if (empty) report.skipped.push({ msg: 'empty animalParts doc', collection: 'animalParts', id: d.id, owner: v1Owner });
      return !empty;
    });

    if (v1Owner === NO_OWNER) {
      const n = g.freezer.length + g.item.length + animalDocs.length;
      if (n > 0 && !ownerMap[NO_OWNER]) {
        err(`${n} docs have no userId; pass an owner for them (ownerMap["${NO_OWNER}"])`, { owner: v1Owner });
        continue;
      }
      if (n === 0) continue;
    }

    const owner = ownerMap[v1Owner] ?? v1Owner;
    const hid = householdIdFor(v1Owner);
    const ctx = { owner: v1Owner, household: hid };

    // ---- freezers (keep IDs)
    const freezerIds = new Set(g.freezer.map(d => d.id));
    const drawerCounts = new Map();
    const freezers = [...g.freezer]
      .sort((a, b) => (a.createTime ?? '').localeCompare(b.createTime ?? '') || a.id.localeCompare(b.id))
      .map((d, sortOrder) => {
        const { name, drawerCount } = d.data;
        if (typeof name !== 'string' || !name.trim()) err('freezer without name', { ...ctx, id: d.id });
        if (!Number.isInteger(drawerCount) || drawerCount < 1) err('freezer with invalid drawerCount', { ...ctx, id: d.id, drawerCount });
        drawerCounts.set(d.id, drawerCount);
        const extra = Object.keys(d.data).filter(k => !['name', 'drawerCount', 'userId'].includes(k));
        if (extra.length) err('freezer has unknown fields', { ...ctx, id: d.id, fields: extra });
        return {
          id: d.id,
          doc: {
            name: typeof name === 'string' ? name.trim() : String(name ?? ''),
            drawerCount,
            sortOrder,
            createdAt: isoToTimestamp(d.createTime),
            updatedAt: isoToTimestamp(d.updateTime ?? d.createTime),
          },
        };
      });

    // ---- prices: animal name -> { name, parts: partName -> euros }
    const animals = new Map();
    for (const d of [...animalDocs].sort((a, b) => (a.createTime ?? '').localeCompare(b.createTime ?? ''))) {
      const name = typeof d.data.name === 'string' ? d.data.name : String(d.data.name ?? '');
      if (!name.trim()) err('animalParts doc without name but with parts', { ...ctx, id: d.id });
      const extra = Object.keys(d.data).filter(k => !['name', 'parts', 'userId'].includes(k));
      if (extra.length) err('animalParts has unknown fields', { ...ctx, id: d.id, fields: extra });
      if (!animals.has(name)) animals.set(name, new Map());
      else warn('duplicate animal merged', { ...ctx, id: d.id, animal: name });
      const parts = animals.get(name);
      for (const [part, price] of Object.entries(d.data.parts ?? {})) {
        if (parts.has(part) && parts.get(part) !== price) {
          err('conflicting prices for the same animal part', { ...ctx, animal: name, part, prices: [parts.get(part), price] });
          continue;
        }
        parts.set(part, price);
      }
    }

    // Items may reference animal/part names with no price entry: add them with price null.
    for (const d of g.item) {
      const { animal, animalPart } = d.data;
      if (typeof animal !== 'string' || !animal || typeof animalPart !== 'string' || !animalPart) {
        err('item without animal or animalPart name', { ...ctx, id: d.id, animal, part: animalPart });
      }
      if (!animals.has(animal)) animals.set(animal, new Map());
      const parts = animals.get(animal);
      if (!parts.has(animalPart)) {
        parts.set(animalPart, undefined);
        warn('item references a part without price; created with priceCents null', { ...ctx, id: d.id, animal, part: animalPart });
      }
    }

    const animalIds = assignIds([...animals.keys()]);
    const partIds = new Map();
    const animalOut = [...animals.entries()]
      .map(([name, parts]) => {
        const ids = assignIds([...parts.keys()]);
        partIds.set(name, ids);
        const partsOut = {};
        for (const [partName, price] of parts) {
          let priceCents = null;
          if (typeof price === 'number' && Number.isFinite(price) && price >= 0) {
            priceCents = Math.round(price * 100);
            if (Math.abs(priceCents - price * 100) > 1e-6) warn('price rounded to cents', { ...ctx, animal: name, part: partName, price });
          } else if (price !== undefined) {
            err('invalid price', { ...ctx, animal: name, part: partName, price });
          }
          partsOut[ids.get(partName)] = { name: partName, priceCents };
        }
        return { id: animalIds.get(name), doc: { name, parts: partsOut, updatedAt: isoToTimestamp(now) } };
      })
      .sort((a, b) => a.id.localeCompare(b.id));

    // ---- items (keep IDs)
    const reservedNames = new Map();
    const anonymizeName = value => {
      if (!reservedNames.has(value)) reservedNames.set(value, `Person ${reservedNames.size + 1}`);
      return reservedNames.get(value);
    };

    const itemOut = [...g.item]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(d => {
        const x = d.data;
        const ictx = { ...ctx, id: d.id };
        const extra = Object.keys(x).filter(
          k => !['freezerId', 'drawerNumber', 'animal', 'animalPart', 'unit', 'weight', 'count', 'date', 'reservedFor', 'userId'].includes(k)
        );
        if (extra.length) err('item has unknown fields', { ...ictx, fields: extra });

        if (!freezerIds.has(x.freezerId)) err('item references a freezer that does not exist for this owner', { ...ictx, freezerId: x.freezerId });

        let drawer = null;
        if (typeof x.drawerNumber === 'number') {
          if (Number.isInteger(x.drawerNumber) && x.drawerNumber >= 1) drawer = x.drawerNumber;
          else err('invalid drawerNumber', { ...ictx, drawerNumber: x.drawerNumber });
        } else if (typeof x.drawerNumber === 'string' && /^\d+$/.test(x.drawerNumber.trim())) {
          drawer = Number(x.drawerNumber.trim());
        } else if (!(typeof x.drawerNumber === 'string' && UNASSIGNED.test(x.drawerNumber.trim())) && x.drawerNumber != null) {
          err('unknown drawerNumber value', { ...ictx, drawerNumber: x.drawerNumber });
        }
        const max = drawerCounts.get(x.freezerId);
        if (drawer !== null && Number.isInteger(max) && drawer > max) warn('drawer above freezer drawerCount', { ...ictx, drawer, drawerCount: max });

        let unit = 'weight';
        if (x.unit === 'count') unit = 'count';
        else if (x.unit !== undefined && x.unit !== null && x.unit !== 'weight') err('unknown unit', { ...ictx, unit: x.unit });

        let weightPerPackageG = null;
        if (typeof x.weight === 'number' && Number.isFinite(x.weight) && x.weight >= 0) weightPerPackageG = x.weight;
        else if (typeof x.weight === 'string' && x.weight.trim() !== '' && Number.isFinite(Number(x.weight))) weightPerPackageG = Number(x.weight);
        else if (!(x.weight === '' || x.weight == null)) err('invalid weight', { ...ictx, weight: x.weight });
        if (unit === 'weight' && weightPerPackageG === null) warn('weight item without weight', ictx);

        let count = null;
        if (typeof x.count === 'number' && Number.isInteger(x.count) && x.count >= 0) count = x.count;
        else if (typeof x.count === 'string' && /^\d+$/.test(x.count.trim())) count = Number(x.count.trim());
        else err('invalid count', { ...ictx, count: x.count });

        if (x.date?.__type !== 'timestamp') err('item without valid date', { ...ictx, date: x.date });

        let reservedFor = typeof x.reservedFor === 'string' && x.reservedFor.trim() !== '' ? x.reservedFor.trim() : null;
        if (x.reservedFor != null && typeof x.reservedFor !== 'string') err('invalid reservedFor', { ...ictx, reservedFor: x.reservedFor });
        if (reservedFor !== null && anonymize) reservedFor = anonymizeName(reservedFor);

        return {
          id: d.id,
          doc: {
            freezerId: x.freezerId,
            drawer,
            animalId: animalIds.get(x.animal),
            partId: partIds.get(x.animal).get(x.animalPart),
            unit,
            weightPerPackageG,
            count,
            frozenAt: x.date,
            reservedFor,
            createdAt: isoToTimestamp(d.createTime),
            updatedAt: isoToTimestamp(d.updateTime ?? d.createTime),
            createdBy: owner,
          },
        };
      });

    households.push({
      id: hid,
      v1Owner,
      doc: {
        name: HOUSEHOLD_NAME,
        ownerId: owner,
        memberIds: [owner],
        createdAt: isoToTimestamp(now),
        schemaVersion: 2,
        migratedFrom: { v1Owner, migratedAt: isoToTimestamp(now), anonymized: anonymize },
      },
      freezers,
      animals: animalOut,
      items: itemOut,
    });
    (users[owner] ??= []).push(hid);
  }

  return { households, users, report };
};

// Value of one v2 item in cents (null if the part has no price). Used by the app and by verify-v2.
export const itemValueCents = (item, priceCents) => {
  if (priceCents === null || priceCents === undefined) return null;
  if (item.unit === 'count') return priceCents * item.count;
  if (item.weightPerPackageG === null) return null;
  return Math.round((priceCents * item.weightPerPackageG * item.count) / 1000);
};
