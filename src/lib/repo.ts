'use client';
// All client writes. Each function returns the Firestore promise; with the offline cache the change
// is visible immediately via the snapshot listeners, and the promise resolves once the server has it.
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { firestore } from './firebase';
import { SCHEMA_VERSION, type Item, type ItemFormOutput, type Part } from './schema';
import { freeCount } from './format';

const db = () => firestore();
const hpath = (hid: string, ...rest: string[]) => ['households', hid, ...rest].join('/');
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

// ---------------------------------------------------------------- items

const itemFields = (v: ItemFormOutput) => ({
  freezerId: v.freezerId,
  drawer: v.drawer,
  animalId: v.animalId,
  partId: v.partId,
  unit: v.unit,
  weightPerPackageG: v.weightPerPackageG,
  count: v.count,
  frozenAt: Timestamp.fromDate(v.frozenAt),
  reservations: v.reservations,
  private: v.private,
});

export const createItem = (hid: string, uid: string, v: ItemFormOutput) =>
  setDoc(doc(collection(db(), hpath(hid, 'items'))), {
    ...itemFields(v),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

export const updateItem = (hid: string, id: string, v: ItemFormOutput) =>
  updateDoc(doc(db(), hpath(hid, 'items', id)), { ...itemFields(v), updatedAt: serverTimestamp() });

export const moveItem = (hid: string, id: string, freezerId: string, drawer: number | null) =>
  updateDoc(doc(db(), hpath(hid, 'items', id)), { freezerId, drawer, updatedAt: serverTimestamp() });

// Take one free (unreserved) package out; the last one removes the entry.
export const takeOne = (hid: string, item: Item) => {
  if (freeCount(item) < 1) return Promise.reject(new Error('Alle Pakete sind reserviert.'));
  return item.count <= 1
    ? deleteItem(hid, item.id)
    : updateDoc(doc(db(), hpath(hid, 'items', item.id)), { count: item.count - 1, updatedAt: serverTimestamp() });
};

// Hand one reserved package to the person it was reserved for.
export const handOut = (hid: string, item: Item, name: string) => {
  const reservations = item.reservations
    .map(r => (r.name === name ? { ...r, count: r.count - 1 } : r))
    .filter(r => r.count > 0);
  return item.count <= 1
    ? deleteItem(hid, item.id)
    : updateDoc(doc(db(), hpath(hid, 'items', item.id)), { count: item.count - 1, reservations, updatedAt: serverTimestamp() });
};

// Put packages aside for someone (adds to an existing reservation with the same name).
export const reserve = (hid: string, item: Item, name: string, count: number) => {
  if (item.private) return Promise.reject(new Error('Private Einträge können nicht reserviert werden.'));
  const key = name.toLocaleLowerCase('de');
  const existing = item.reservations.some(r => r.name.toLocaleLowerCase('de') === key);
  const reservations = existing
    ? item.reservations.map(r => (r.name.toLocaleLowerCase('de') === key ? { ...r, count: r.count + count } : r))
    : [...item.reservations, { name, count }];
  return updateDoc(doc(db(), hpath(hid, 'items', item.id)), { reservations, updatedAt: serverTimestamp() });
};

// Private entries are not for sale; only an entry without reservations can be made private.
export const setPrivate = (hid: string, item: Item, value: boolean) => {
  if (value && item.reservations.length) return Promise.reject(new Error('Entferne erst die Reservierungen.'));
  return updateDoc(doc(db(), hpath(hid, 'items', item.id)), { private: value, updatedAt: serverTimestamp() });
};

export const cancelReservation = (hid: string, item: Item, name: string) =>
  updateDoc(doc(db(), hpath(hid, 'items', item.id)), {
    reservations: item.reservations.filter(r => r.name !== name),
    updatedAt: serverTimestamp(),
  });

export const deleteItem = (hid: string, id: string) => writeBatch(db()).delete(doc(db(), hpath(hid, 'items', id))).commit();

// Undo for delete / take-out: write the previous state back with the same ID.
export const restoreItem = (hid: string, item: Item) => {
  const { id, ...data } = item;
  return setDoc(doc(db(), hpath(hid, 'items', id)), { ...(data as DocumentData), updatedAt: serverTimestamp() });
};

// ---------------------------------------------------------------- freezers

export const createFreezer = (hid: string, name: string, drawerCount: number, sortOrder: number) =>
  setDoc(doc(collection(db(), hpath(hid, 'freezers'))), {
    name,
    drawerCount,
    sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

// Saves the freezer and, in the same batch, puts the given items into `moveTo` (used when switching
// between "no drawers" and drawers). Firestore allows 500 writes per batch, so very large freezers
// are split into several batches; the freezer itself is always in the first one.
export const updateFreezer = async (
  hid: string,
  id: string,
  name: string,
  drawerCount: number,
  move: { itemIds: string[]; to: number | null } = { itemIds: [], to: null }
) => {
  const ids = [...move.itemIds];
  let batch = writeBatch(db()).update(doc(db(), hpath(hid, 'freezers', id)), { name, drawerCount, updatedAt: serverTimestamp() });
  let writes = 1;
  const commits: Promise<void>[] = [];
  for (const iid of ids) {
    if (writes === 500) {
      commits.push(batch.commit());
      batch = writeBatch(db());
      writes = 0;
    }
    batch.update(doc(db(), hpath(hid, 'items', iid)), { drawer: move.to, updatedAt: serverTimestamp() });
    writes++;
  }
  commits.push(batch.commit());
  await Promise.all(commits);
};

// Deletes the freezer and everything in it (as in v1), in one batch.
export const deleteFreezer = (hid: string, id: string, itemIds: string[]) => {
  const batch = writeBatch(db());
  for (const iid of itemIds) batch.delete(doc(db(), hpath(hid, 'items', iid)));
  batch.delete(doc(db(), hpath(hid, 'freezers', id)));
  return batch.commit();
};

// ---------------------------------------------------------------- animals / parts (prices)

export const createAnimal = (hid: string, name: string, firstPart?: Part) =>
  setDoc(doc(collection(db(), hpath(hid, 'animals'))), {
    name,
    parts: firstPart ? { [newId()]: firstPart } : {},
    updatedAt: serverTimestamp(),
  });

export const renameAnimal = (hid: string, aid: string, name: string) =>
  updateDoc(doc(db(), hpath(hid, 'animals', aid)), { name, updatedAt: serverTimestamp() });

export const deleteAnimal = (hid: string, aid: string) =>
  writeBatch(db()).delete(doc(db(), hpath(hid, 'animals', aid))).commit();

export const savePart = (hid: string, aid: string, part: Part, partId: string = newId()) =>
  updateDoc(doc(db(), hpath(hid, 'animals', aid)), { [`parts.${partId}`]: part, updatedAt: serverTimestamp() });

export const deletePart = (hid: string, aid: string, partId: string) =>
  updateDoc(doc(db(), hpath(hid, 'animals', aid)), { [`parts.${partId}`]: deleteField(), updatedAt: serverTimestamp() });

// ---------------------------------------------------------------- households

export const createHousehold = async (user: { uid: string; displayName: string | null; photoURL: string | null }, name: string) => {
  const ref = doc(collection(db(), 'households'));
  const batch = writeBatch(db());
  batch.set(ref, {
    name,
    ownerId: user.uid,
    memberIds: [user.uid],
    memberProfiles: { [user.uid]: { displayName: user.displayName, photoURL: user.photoURL } },
    createdAt: serverTimestamp(),
    schemaVersion: SCHEMA_VERSION,
  });
  batch.set(doc(db(), 'users', user.uid), { householdIds: arrayUnion(ref.id), activeHouseholdId: ref.id }, { merge: true });
  await batch.commit();
  return ref.id;
};

export const renameHousehold = (hid: string, name: string) => updateDoc(doc(db(), 'households', hid), { name });

// Owner removes a member. The member's own users doc still lists the household; the app ignores
// households it can no longer read.
export const removeMember = (hid: string, memberUid: string) =>
  updateDoc(doc(db(), 'households', hid), { memberIds: arrayRemove(memberUid), [`memberProfiles.${memberUid}`]: deleteField() });

export const leaveHousehold = async (hid: string, uid: string, nextActive: string | null) => {
  await updateDoc(doc(db(), 'households', hid), { memberIds: arrayRemove(uid), [`memberProfiles.${uid}`]: deleteField() });
  await setDoc(doc(db(), 'users', uid), { householdIds: arrayRemove(hid), activeHouseholdId: nextActive }, { merge: true });
};
