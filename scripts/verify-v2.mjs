// Verifies a v2 migration against its v1 source, independently of transform.mjs:
// every v1 freezer/item/price is looked up in v2 and compared field by field (names resolved back
// through the animal/part IDs). Read-only. Exits 1 on any mismatch.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<target env> scripts/verify-v2.mjs [--source=firestore|<backup.json>]

import { initAdmin } from './lib/admin.mjs';
import { encode } from './lib/firestore-json.mjs';
import { householdIdFor, NO_OWNER } from './migration/transform.mjs';
import { loadFromBackup, loadFromFirestore } from './migration/source.mjs';

const sourceArg = process.argv.find(a => a.startsWith('--source='))?.split('=').slice(1).join('=') ?? 'firestore';
const { db, projectId } = initAdmin();
const v1 = sourceArg === 'firestore' ? await loadFromFirestore(db) : loadFromBackup(sourceArg).v1;
console.log(`Verifying ${projectId} against ${sourceArg === 'firestore' ? 'its live v1 data' : sourceArg}`);

const problems = [];
const bad = (msg, ctx = {}) => problems.push({ msg, ...ctx });
const owner = d => (typeof d.data.userId === 'string' && d.data.userId.trim() !== '' ? d.data.userId : NO_OWNER);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const owners = [...new Set([...v1.freezer, ...v1.item, ...v1.animalParts.filter(d => d.data.name)].map(owner))].sort();
const totals = { freezers: 0, items: 0, packages: 0, weightG: 0, prices: 0 };

for (const o of owners) {
  const hid = householdIdFor(o);
  const ctx = { owner: `…${o.slice(-4)}`, household: hid };
  const hSnap = await db.doc(`households/${hid}`).get();
  if (!hSnap.exists) {
    bad('household missing', ctx);
    continue;
  }
  const h = hSnap.data();
  if (h.migratedFrom?.v1Owner !== o) bad('household migratedFrom.v1Owner mismatch', ctx);
  if (!h.memberIds?.includes(h.ownerId)) bad('owner is not a member', ctx);
  const user = (await db.doc(`users/${h.ownerId}`).get()).data();
  if (!user?.householdIds?.includes(hid)) bad('users/{owner}.householdIds does not contain household', ctx);
  const anonymized = h.migratedFrom?.anonymized === true;

  const read = async col => new Map((await db.collection(`households/${hid}/${col}`).get()).docs.map(d => [d.id, encode(d.data())]));
  const [freezers, animals, items] = await Promise.all([read('freezers'), read('animals'), read('items')]);

  // freezers
  const v1Freezers = v1.freezer.filter(d => owner(d) === o);
  if (freezers.size !== v1Freezers.length) bad('freezer count differs', { ...ctx, v1: v1Freezers.length, v2: freezers.size });
  for (const d of v1Freezers) {
    const f = freezers.get(d.id);
    if (!f) bad('freezer missing', { ...ctx, id: d.id });
    else if (f.name !== String(d.data.name).trim() || f.drawerCount !== d.data.drawerCount) bad('freezer differs', { ...ctx, id: d.id });
  }
  totals.freezers += freezers.size;

  // prices
  const findPart = (animalName, partName) => {
    const a = [...animals.values()].find(x => x.name === animalName);
    const p = a && Object.values(a.parts).find(x => x.name === partName);
    return p;
  };
  for (const d of v1.animalParts.filter(x => owner(x) === o && x.data.name)) {
    for (const [part, euro] of Object.entries(d.data.parts ?? {})) {
      const p = findPart(d.data.name, part);
      if (!p) bad('price missing', { ...ctx, animal: d.data.name, part });
      else if (p.priceCents !== Math.round(euro * 100)) bad('price differs', { ...ctx, animal: d.data.name, part, v1: euro, v2: p.priceCents });
      totals.prices++;
    }
  }

  // items
  const v1Items = v1.item.filter(d => owner(d) === o);
  if (items.size !== v1Items.length) bad('item count differs', { ...ctx, v1: v1Items.length, v2: items.size });
  const nameOf = (animalId, partId) => {
    const a = [...animals.entries()].find(([id]) => id === animalId)?.[1];
    return { animal: a?.name, part: a?.parts?.[partId]?.name };
  };
  for (const d of v1Items) {
    const x = d.data;
    const i = items.get(d.id);
    const ictx = { ...ctx, id: d.id };
    if (!i) {
      bad('item missing', ictx);
      continue;
    }
    const names = nameOf(i.animalId, i.partId);
    if (names.animal !== x.animal || names.part !== x.animalPart) bad('item animal/part differs', ictx);
    if (i.freezerId !== x.freezerId) bad('item freezer differs', ictx);
    const drawer = typeof x.drawerNumber === 'number' ? x.drawerNumber : /^\d+$/.test(String(x.drawerNumber).trim()) ? Number(x.drawerNumber) : null;
    if (i.drawer !== drawer) bad('item drawer differs', { ...ictx, v1: x.drawerNumber, v2: i.drawer });
    if (i.unit !== (x.unit === 'count' ? 'count' : 'weight')) bad('item unit differs', ictx);
    const weight = x.weight === '' || x.weight == null ? null : Number(x.weight);
    if (i.weightPerPackageG !== weight) bad('item weight differs', { ...ictx, v1: x.weight, v2: i.weightPerPackageG });
    if (i.count !== Number(x.count)) bad('item count differs', ictx);
    if (!same(i.frozenAt, x.date)) bad('item date differs', ictx);
    const reserved = typeof x.reservedFor === 'string' && x.reservedFor.trim() ? x.reservedFor.trim() : null;
    // schema 2 stores reservedFor; schema 3 (migrate-v3-reservations) one reservation covering the whole entry
    const v2Reserved = Array.isArray(i.reservations)
      ? i.reservations.length === 0
        ? null
        : i.reservations.length === 1 && i.reservations[0].count === i.count
          ? i.reservations[0].name
          : '<changed>'
      : i.reservedFor;
    if (anonymized ? (v2Reserved === null) !== (reserved === null) : v2Reserved !== reserved) bad('item reservation differs', ictx);
    totals.packages += i.count;
    if (i.unit === 'weight' && i.weightPerPackageG !== null) totals.weightG += i.weightPerPackageG * i.count;
  }
  for (const id of items.keys()) if (!v1Items.some(d => d.id === id)) bad('extra item in v2', { ...ctx, id });
  totals.items += items.size;
}

console.log(`Checked ${owners.length} households: ${totals.freezers} freezers, ${totals.items} items (${totals.packages} packages, ${(totals.weightG / 1000).toFixed(2)} kg by weight), ${totals.prices} prices.`);
if (problems.length) {
  for (const p of problems) console.log('  ✖', JSON.stringify(p));
  console.error(`\n✖ ${problems.length} problems found.`);
  process.exit(1);
}
console.log('✔ v2 matches v1 exactly (every freezer, item and price).');
process.exit(0);
