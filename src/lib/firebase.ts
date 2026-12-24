'use client';
// Client Firebase. Firestore is created lazily in the browser with a persistent (IndexedDB) cache,
// so the app keeps working offline at the freezer and syncs when the connection is back.
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const config = {
  apiKey: process.env.NEXT_PUBLIC_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_APP_ID,
};

let app: FirebaseApp | undefined;
let db: Firestore | undefined;

export const firebaseApp = () => (app ??= getApps()[0] ?? initializeApp(config));
export const firebaseAuth = (): Auth => getAuth(firebaseApp());
export const firestore = (): Firestore =>
  (db ??= initializeFirestore(firebaseApp(), {
    localCache:
      typeof window === 'undefined' ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  }));
