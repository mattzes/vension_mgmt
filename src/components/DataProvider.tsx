'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, setDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { firestore } from '@/lib/firebase';
import { isAnimalColor } from '@/lib/animalColors';
import type { Animal, Freezer, Household, Item, UserDoc } from '@/lib/schema';

// Reading is tolerant of a not-yet-migrated v2 item (reservedFor); writing needs schema v3.
const toItem = (id: string, data: Record<string, unknown>): Item => {
  const { reservedFor, reservations, private: isPrivate, ...rest } = data;
  return {
    id,
    ...rest,
    private: isPrivate === true,
    reservations: Array.isArray(reservations)
      ? reservations
      : typeof reservedFor === 'string' && reservedFor
        ? [{ name: reservedFor, count: Number(rest.count) || 1 }]
        : [],
  } as Item;
};
import { useAuth } from './AuthProvider';

type DataState = {
  userDoc: UserDoc | null;
  households: Household[];
  household: Household | null;
  freezers: Freezer[];
  animals: Animal[];
  items: Item[];
  // true once the user doc and all of the user's household docs have loaded
  ready: boolean;
  // true once freezers, animals and items of the active household have loaded
  dataReady: boolean;
  isOwner: boolean;
  setActiveHousehold: (hid: string) => Promise<void>;
};

const DataContext = createContext<DataState | null>(null);

export const useData = () => {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData outside DataProvider');
  return ctx;
};

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [userDoc, setUserDoc] = useState<UserDoc | null>(null);
  const [userLoaded, setUserLoaded] = useState(false);
  // undefined = still loading, null = not readable (removed from household / deleted)
  const [householdMap, setHouseholdMap] = useState<Record<string, Household | null | undefined>>({});
  // snapshots are tagged with their household so a switch never shows the previous household's data
  type Tagged<T> = { hid: string; data: T[] } | null;
  const [freezerSnap, setFreezers] = useState<Tagged<Freezer>>(null);
  const [animalSnap, setAnimals] = useState<Tagged<Animal>>(null);
  const [itemSnap, setItems] = useState<Tagged<Item>>(null);

  // user doc
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(firestore(), 'users', uid),
      snap => {
        setUserDoc((snap.data() as UserDoc | undefined) ?? {});
        setUserLoaded(true);
      },
      () => setUserLoaded(true)
    );
  }, [uid]);

  // keep the user's own profile fields current (used for the members list)
  useEffect(() => {
    if (!user || !userLoaded) return;
    const profile = { displayName: user.displayName ?? null, email: user.email ?? null, photoURL: user.photoURL ?? null };
    if (userDoc && userDoc.displayName === profile.displayName && userDoc.email === profile.email && userDoc.photoURL === profile.photoURL) return;
    setDoc(doc(firestore(), 'users', user.uid), { ...profile, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
  }, [user, userDoc, userLoaded]);

  const householdIds = useMemo(() => userDoc?.householdIds ?? [], [userDoc]);
  const householdKey = householdIds.join(',');

  // one listener per household the user belongs to
  useEffect(() => {
    if (!uid) return;
    const ids = householdKey ? householdKey.split(',') : [];
    const unsubs = ids.map(id =>
      onSnapshot(
        doc(firestore(), 'households', id),
        snap => setHouseholdMap(prev => ({ ...prev, [id]: snap.exists() ? ({ id, ...snap.data() } as Household) : null })),
        () => setHouseholdMap(prev => ({ ...prev, [id]: null }))
      )
    );
    return () => unsubs.forEach(u => u());
  }, [uid, householdKey]);

  const households = useMemo(
    () => householdIds.map(id => householdMap[id]).filter((h): h is Household => Boolean(h)),
    [householdIds, householdMap]
  );
  const ready = userLoaded && householdIds.every(id => householdMap[id] !== undefined);
  const household =
    households.find(h => h.id === userDoc?.activeHouseholdId) ?? households[0] ?? null;
  const hid = household?.id ?? null;

  // the user's own profile inside the household (for other members' lists)
  useEffect(() => {
    if (!user || !household) return;
    const mine = household.memberProfiles?.[user.uid];
    if (mine && mine.displayName === (user.displayName ?? null) && mine.photoURL === (user.photoURL ?? null)) return;
    updateDoc(doc(firestore(), 'households', household.id), {
      [`memberProfiles.${user.uid}`]: { displayName: user.displayName ?? null, photoURL: user.photoURL ?? null },
    }).catch(() => {});
  }, [user, household]);

  // active household data
  useEffect(() => {
    if (!hid) return;
    const db = firestore();
    const base = `households/${hid}`;
    const subs = [
      onSnapshot(query(collection(db, base, 'freezers'), orderBy('sortOrder')), s =>
        setFreezers({ hid, data: s.docs.map(d => ({ id: d.id, ...d.data() }) as Freezer) })
      ),
      onSnapshot(collection(db, base, 'animals'), s =>
        setAnimals({
          hid,
          data: s.docs.map(d => ({ id: d.id, ...d.data(), color: isAnimalColor(d.get('color')) ? d.get('color') : null }) as Animal).sort((a, b) => a.name.localeCompare(b.name, 'de')),
        })
      ),
      onSnapshot(collection(db, base, 'items'), s => setItems({ hid, data: s.docs.map(d => toItem(d.id, d.data())) })),
    ];
    return () => subs.forEach(u => u());
  }, [hid]);

  const setActiveHousehold = useCallback(
    async (id: string) => {
      if (!uid) return;
      await setDoc(doc(firestore(), 'users', uid), { activeHouseholdId: id }, { merge: true });
    },
    [uid]
  );

  const current = <T,>(snap: Tagged<T>) => (snap && snap.hid === hid ? snap.data : null);
  const freezers = current(freezerSnap);
  const animals = current(animalSnap);
  const items = current(itemSnap);

  const value: DataState = {
    userDoc,
    households,
    household,
    freezers: freezers ?? [],
    animals: animals ?? [],
    items: items ?? [],
    ready,
    dataReady: freezers !== null && animals !== null && items !== null,
    isOwner: Boolean(household && uid && household.ownerId === uid),
    setActiveHousehold,
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
