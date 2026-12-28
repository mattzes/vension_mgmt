// End-to-end test of firestore.rules against a real (non-production) project.
// Creates temporary test users (custom tokens) and a test household, runs allow/deny checks through
// the Firestore REST API with real ID tokens, then deletes everything it created.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=.env.local scripts/test-rules.mjs

import { initAdmin, PRODUCTION_PROJECT_ID } from './lib/admin.mjs';

const { db, auth, projectId } = initAdmin();
if (projectId === PRODUCTION_PROJECT_ID) throw new Error('Refusing to run rule tests on production.');
const API_KEY = process.env.NEXT_PUBLIC_API_KEY;
const BASE = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

const P = 'rules-test-';
const OWNER = `${P}owner`, MEMBER = `${P}member`, OUTSIDER = `${P}outsider`;
const HID = `${P}household`;
const OWN_HID = `${P}outsider-household`;

// ---------------------------------------------------------------- REST helpers
const toValue = v => {
  if (v === null) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  return { stringValue: String(v) };
};
const toFields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));

const tokenFor = async uid => {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const json = await res.json();
  if (!json.idToken) throw new Error(`sign-in failed for ${uid}: ${JSON.stringify(json)}`);
  return json.idToken;
};

const req = async (token, method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  await res.text();
  return res.status;
};
const get = (t, path) => req(t, 'GET', path);
const list = (t, path) => req(t, 'GET', `${path}?pageSize=5`);
const create = (t, col, id, data) => req(t, 'POST', `${col}?documentId=${id}`, { fields: toFields(data) });
// Keys may be dotted field paths ("parts.keule", "memberProfiles.`some-uid`"): they go into the update
// mask as-is, and into the body as nested maps.
const splitPath = path => [...path.matchAll(/`([^`]+)`|([^.]+)/g)].map(m => m[1] ?? m[2]);
const nest = data => {
  const out = {};
  for (const [path, value] of Object.entries(data)) {
    const parts = splitPath(path);
    let node = out;
    for (const p of parts.slice(0, -1)) node = node[p] ??= {};
    node[parts.at(-1)] = value;
  }
  return out;
};
const patch = (t, path, data) =>
  req(t, 'PATCH', `${path}?${Object.keys(data).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&')}`, { fields: toFields(nest(data)) });
const del = (t, path) => req(t, 'DELETE', path);
// household create needs createdAt == request.time -> server timestamp transform via :commit
const createHousehold = (t, id, data) =>
  fetch(`${BASE}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `projects/${projectId}/databases/(default)/documents/households/${id}`, fields: toFields(data) },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: false },
        },
      ],
    }),
  }).then(async r => (await r.text(), r.status));

// ---------------------------------------------------------------- test runner
const results = [];
const expect = async (name, promise, allowed) => {
  const status = await promise;
  const ok = allowed ? status === 200 : status === 403;
  results.push({ name, ok, status });
  console.log(`${ok ? '✔' : '✖'} ${allowed ? 'ALLOW' : 'DENY '} ${name} (HTTP ${status})`);
};

const validRemoval = (extra = {}) => ({
  kind: 'sold', count: 2, priceCents: 2500, valueCents: 2400, buyer: 'Opa', itemId: 'i1', freezerId: 'f1', animalId: 'reh', partId: 'keule',
  animalName: 'Reh', partName: 'Keule', unit: 'weight', weightPerPackageG: 500, at: new Date(), createdBy: MEMBER, createdAt: new Date(), updatedAt: new Date(), ...extra,
});

const validItem = (extra = {}) => ({
  freezerId: 'f1', drawer: 2, animalId: 'reh', partId: 'keule', unit: 'weight', weightPerPackageG: 500, count: 3,
  frozenAt: new Date('2025-10-01T00:00:00Z'), reservations: [], private: false, createdAt: new Date(), updatedAt: new Date(), createdBy: MEMBER, ...extra,
});

const cleanup = async () => {
  for (const id of [HID, OWN_HID, `${P}stolen`, `${P}old`]) await db.recursiveDelete(db.doc(`households/${id}`));
  for (const uid of [OWNER, MEMBER, OUTSIDER]) {
    await db.doc(`users/${uid}`).delete();
    await auth.deleteUser(uid).catch(() => {});
  }
};

try {
  await cleanup();
  // fixture via admin (bypasses rules)
  await db.doc(`households/${HID}`).set({ name: 'Testhaushalt', ownerId: OWNER, memberIds: [OWNER, MEMBER], createdAt: new Date(), schemaVersion: 6 });
  await db.doc(`households/${HID}/freezers/f1`).set({ name: 'Truhe', drawerCount: 5, sortOrder: 0 });
  await db.doc(`households/${HID}/animals/reh`).set({ name: 'Reh', color: null, parts: { keule: { name: 'Keule', priceCents: 1850 } } });
  await db.doc(`households/${HID}/items/i1`).set(validItem({ createdBy: OWNER }));
  await db.doc(`users/${MEMBER}`).set({ householdIds: [HID], activeHouseholdId: HID });

  const [owner, member, outsider] = await Promise.all([OWNER, MEMBER, OUTSIDER].map(tokenFor));
  const H = `/households/${HID}`;

  console.log(`\nProject ${projectId}\n-- reading`);
  await expect('anonymous reads household', get(null, H), false);
  await expect('outsider reads household', get(outsider, H), false);
  await expect('outsider lists items', list(outsider, `${H}/items`), false);
  await expect('outsider reads freezer', get(outsider, `${H}/freezers/f1`), false);
  await expect('member reads household', get(member, H), true);
  await expect('member lists items', list(member, `${H}/items`), true);
  await expect('member lists freezers', list(member, `${H}/freezers`), true);
  await expect('member reads own user doc', get(member, `/users/${MEMBER}`), true);
  await expect('member reads another user doc', get(member, `/users/${OWNER}`), false);
  await expect('member reads v1 collection "item"', list(member, '/item'), false);
  await expect('member reads invites', list(member, '/invites'), false);
  await expect('member reads migrations', get(member, '/migrations/v2'), false);

  console.log('-- items');
  await expect('member creates valid item', create(member, `${H}/items`, 'i2', validItem()), true);
  await expect('member creates item with unknown field', create(member, `${H}/items`, 'i3', validItem({ userId: 'x' })), false);
  await expect('member creates item with count as string', create(member, `${H}/items`, 'i4', validItem({ count: '3' })), false);
  await expect('member creates item with drawer 0', create(member, `${H}/items`, 'i5', validItem({ drawer: 0 })), false);
  await expect('member creates item with bad unit', create(member, `${H}/items`, 'i6', validItem({ unit: 'kg' })), false);
  await expect('member creates item with reservations', create(member, `${H}/items`, 'i9', validItem({ reservations: [{ name: 'Opa', count: 2 }] })), true);
  await expect('member creates item with old field reservedFor', create(member, `${H}/items`, 'i10', validItem({ reservedFor: 'Opa' })), false);
  await expect('member creates private item', create(member, `${H}/items`, 'i12', validItem({ private: true })), true);
  await expect('member creates item without private flag', create(member, `${H}/items`, 'i13', (({ private: _p, ...rest }) => rest)(validItem())), false);
  await expect('member creates private item with reservations', create(member, `${H}/items`, 'i14', validItem({ private: true, reservations: [{ name: 'Opa', count: 1 }] })), false);
  await expect('member creates item with private as string', create(member, `${H}/items`, 'i15', validItem({ private: 'ja' })), false);
  await expect('member creates item with reservations as string', create(member, `${H}/items`, 'i11', validItem({ reservations: 'Opa' })), false);
  await expect('outsider creates household with old schema 5', createHousehold(outsider, `${P}old`, { name: 'Alt', ownerId: OUTSIDER, memberIds: [OUTSIDER], schemaVersion: 5 }), false);
  await expect('member restores owner\'s item (undo)', create(member, `${H}/items`, 'i7', validItem({ createdBy: OWNER })), true);
  await expect('member updates item count', patch(member, `${H}/items/i1`, { count: 2 }), true);
  await expect('member changes createdBy', patch(member, `${H}/items/i1`, { createdBy: MEMBER }), false);
  await expect('outsider creates item', create(outsider, `${H}/items`, 'i8', validItem({ createdBy: OUTSIDER })), false);
  await expect('outsider deletes item', del(outsider, `${H}/items/i1`), false);
  await expect('member deletes item', del(member, `${H}/items/i2`), true);

  console.log('-- removals');
  await expect('member records a sale', create(member, `${H}/removals`, 'r1', validRemoval()), true);
  await expect('member records private use', create(member, `${H}/removals`, 'r2', validRemoval({ kind: 'private', priceCents: null, buyer: null })), true);
  await expect('outsider reads removal', get(outsider, `${H}/removals/r1`), false);
  await expect('outsider records a sale', create(outsider, `${H}/removals`, 'r3', validRemoval({ createdBy: OUTSIDER })), false);
  await expect('member records private use with a price', create(member, `${H}/removals`, 'r4', validRemoval({ kind: 'private' })), false);
  await expect('member records removal of 0 packages', create(member, `${H}/removals`, 'r5', validRemoval({ count: 0 })), false);
  await expect('member records removal with unknown field', create(member, `${H}/removals`, 'r6', validRemoval({ note: 'x' })), false);
  await expect('member corrects sale price', patch(member, `${H}/removals/r1`, { priceCents: 2000 }), true);
  await expect('member deletes removal', del(member, `${H}/removals/r2`), true);

  console.log('-- freezers / prices');
  await expect('member creates freezer', create(member, `${H}/freezers`, 'f2', { name: 'Keller', drawerCount: 7, sortOrder: 1 }), true);
  await expect('member creates freezer without drawers', create(member, `${H}/freezers`, 'f4', { name: 'Kiste', drawerCount: 0, sortOrder: 3 }), true);
  await expect('member creates freezer with -1 drawers', create(member, `${H}/freezers`, 'f5', { name: 'Y', drawerCount: -1, sortOrder: 4 }), false);
  await expect('member creates freezer with 99 drawers', create(member, `${H}/freezers`, 'f3', { name: 'X', drawerCount: 99, sortOrder: 2 }), false);
  await expect('member updates a price', patch(member, `${H}/animals/reh`, { 'parts.keule': { name: 'Keule', priceCents: 1900 } }), true);
  {
    const price = (await db.doc(`households/${HID}/animals/reh`).get()).get('parts.keule.priceCents');
    results.push({ name: 'price really updated to 1900', ok: price === 1900, status: price });
    console.log(`${price === 1900 ? '✔' : '✖'} CHECK price really updated to 1900 (is ${price})`);
  }
  await expect('member sets animal colour', patch(member, `${H}/animals/reh`, { color: 'green' }), true);
  await expect('member sets unknown animal colour', patch(member, `${H}/animals/reh`, { color: '#ff0000' }), false);
  await expect('member creates animal with colour', create(member, `${H}/animals`, 'rot', { name: 'Rotwild', color: 'red', parts: {} }), true);
  await expect('member creates animal without colour field', create(member, `${H}/animals`, 'dam', { name: 'Damwild', parts: {} }), false);
  await expect('outsider updates a price', patch(outsider, `${H}/animals/reh`, { 'parts.keule': { name: 'Keule', priceCents: 1 } }), false);

  console.log('-- household');
  await expect('member renames household', patch(member, H, { name: 'Gekapert' }), false);
  await expect('member adds someone to memberIds', patch(member, H, { memberIds: [OWNER, MEMBER, OUTSIDER] }), false);
  await expect('member sets own profile', patch(member, H, { [`memberProfiles.\`${MEMBER}\``]: { displayName: 'M', photoURL: null } }), true);
  await expect('member sets another member\'s profile', patch(member, H, { [`memberProfiles.\`${OWNER}\``]: { displayName: 'X', photoURL: null } }), false);
  await expect('owner renames household', patch(owner, H, { name: 'Neuer Name' }), true);
  await expect('owner adds outsider to memberIds directly', patch(owner, H, { memberIds: [OWNER, MEMBER, OUTSIDER] }), false);
  await expect('owner changes ownerId', patch(owner, H, { ownerId: MEMBER }), false);
  await expect('owner deletes household via client', del(owner, H), false);
  await expect('outsider creates own household', createHousehold(outsider, OWN_HID, { name: 'Meins', ownerId: OUTSIDER, memberIds: [OUTSIDER], schemaVersion: 6 }), true);
  await expect('outsider creates household owned by someone else', createHousehold(outsider, `${P}stolen`, { name: 'X', ownerId: OWNER, memberIds: [OWNER, OUTSIDER], schemaVersion: 6 }), false);
  await expect('owner tries to leave', patch(owner, H, { memberIds: [MEMBER] }), false);
  await expect('member leaves', patch(member, H, { memberIds: [OWNER] }), true);
  await expect('former member reads household', get(member, H), false);
  await expect('former member lists items', list(member, `${H}/items`), false);
} finally {
  await cleanup();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Test users and data removed.`);
process.exit(failed.length ? 1 : 0);
