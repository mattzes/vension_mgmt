// Read-only analysis of the v1 Firestore data, used to plan the v2 migration.
// It never writes. It prints aggregate counts only (no item contents), plus user IDs.
//
// Usage: node --env-file=.env.local scripts/analyze-prod.mjs [--json]

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const app = initializeApp({
  credential: cert({
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    projectId: process.env.NEXT_PUBLIC_PROJECT_ID,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
});
const db = getFirestore(app);

const ownerKey = data => (!('userId' in data) ? '<missing>' : data.userId === null ? '<null>' : data.userId === '' ? '<empty>' : data.userId);
const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : v?.constructor?.name === 'Timestamp' ? 'Timestamp' : typeof v);
const inc = (obj, key, by = 1) => (obj[key] = (obj[key] ?? 0) + by);

const [freezerSnap, itemSnap, animalSnap] = await Promise.all(
  ['freezer', 'item', 'animalParts'].map(c => db.collection(c).get())
);
const topLevel = (await db.listCollections()).map(c => c.id);

const owners = {};
const ensureOwner = k => (owners[k] ??= { freezers: 0, items: 0, animals: 0, parts: 0 });

const freezerIds = new Set();
const freezerFields = {};
for (const doc of freezerSnap.docs) {
  const d = doc.data();
  freezerIds.add(doc.id);
  ensureOwner(ownerKey(d)).freezers++;
  for (const [k, v] of Object.entries(d)) inc(freezerFields, `${k}:${typeOf(v)}`);
}

// prices by owner -> animal name -> parts
const priceIndex = {};
const animalFields = {};
const duplicateAnimals = [];
const priceValueTypes = {};
let zeroPrices = 0;
for (const doc of animalSnap.docs) {
  const d = doc.data();
  const owner = ownerKey(d);
  const o = ensureOwner(owner);
  o.animals++;
  for (const [k, v] of Object.entries(d)) inc(animalFields, `${k}:${typeOf(v)}`);
  priceIndex[owner] ??= {};
  if (priceIndex[owner][d.name]) duplicateAnimals.push({ owner, animal: d.name });
  priceIndex[owner][d.name] = { ...(priceIndex[owner][d.name] ?? {}), ...(d.parts ?? {}) };
  for (const v of Object.values(d.parts ?? {})) {
    o.parts++;
    inc(priceValueTypes, typeOf(v));
    if (v === 0) zeroPrices++;
  }
}

const itemFields = {};
const drawerValues = {};
const unitValues = {};
const weightTypes = {};
const countTypes = {};
const missingPrice = {};
let orphanFreezer = 0;
let countOver1 = 0;
let fractionalWeight = 0;
let datesMin = null;
let datesMax = null;
for (const doc of itemSnap.docs) {
  const d = doc.data();
  const owner = ownerKey(d);
  ensureOwner(owner).items++;
  for (const [k, v] of Object.entries(d)) inc(itemFields, `${k}:${typeOf(v)}`);
  inc(drawerValues, typeof d.drawerNumber === 'number' ? 'number' : `${typeOf(d.drawerNumber)}:${JSON.stringify(d.drawerNumber)}`);
  inc(unitValues, String(d.unit ?? '<missing>'));
  inc(weightTypes, typeOf(d.weight));
  inc(countTypes, typeOf(d.count));
  if (typeof d.weight === 'number' && !Number.isInteger(d.weight)) fractionalWeight++;
  if (Number(d.count) > 1) countOver1++;
  if (!freezerIds.has(d.freezerId)) orphanFreezer++;
  const parts = priceIndex[owner]?.[d.animal];
  if (!parts || !(d.animalPart in parts)) inc(missingPrice, `${d.animal} / ${d.animalPart}`);
  const ms = d.date?.toMillis?.();
  if (ms !== undefined) {
    datesMin = datesMin === null ? ms : Math.min(datesMin, ms);
    datesMax = datesMax === null ? ms : Math.max(datesMax, ms);
  }
}

// Resolve owner uids to emails, so you can decide which account owns which household.
const auth = getAuth(app);
const ownerAccounts = {};
for (const key of Object.keys(owners)) {
  if (key.startsWith('<')) continue;
  try {
    const u = await auth.getUser(key);
    ownerAccounts[key] = u.email ?? '(no email)';
  } catch {
    ownerAccounts[key] = '(no Auth account)';
  }
}

const report = {
  topLevelCollections: topLevel,
  totals: { freezers: freezerSnap.size, items: itemSnap.size, animalParts: animalSnap.size },
  owners,
  ownerAccounts,
  fields: { freezer: freezerFields, item: itemFields, animalParts: animalFields },
  items: {
    drawerValues,
    unitValues,
    weightTypes,
    countTypes,
    fractionalWeight,
    countOver1,
    orphanFreezer,
    dateRange: datesMin === null ? null : [new Date(datesMin).toISOString(), new Date(datesMax).toISOString()],
    missingPrice,
  },
  prices: { valueTypes: priceValueTypes, zeroPrices, duplicateAnimals },
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.dir(report, { depth: null });
}
process.exit(0);
