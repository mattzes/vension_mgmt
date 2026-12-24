'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore';
import { firebaseAuth, firestore } from '@/lib/firebase';

type AuthState = {
  status: 'loading' | 'signedIn' | 'signedOut';
  user: User | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  error: string | null;
};

const AuthContext = createContext<AuthState | null>(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
};

// Installed PWA (iOS standalone etc.): popups are unreliable there, use the redirect flow.
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

const authErrorMessage = (code: string) => {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null; // user cancelled, no message
    case 'auth/network-request-failed':
      return 'Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.';
    case 'auth/unauthorized-domain':
      return 'Diese Adresse ist für die Anmeldung nicht freigegeben.';
    default:
      return 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.';
  }
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const auth = firebaseAuth();
    getRedirectResult(auth).catch(e => setError(authErrorMessage(e.code)));
    return onAuthStateChanged(auth, u => {
      setUser(u);
      setStatus(u ? 'signedIn' : 'signedOut');
    });
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    const auth = firebaseAuth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      if (isStandalone()) await signInWithRedirect(auth, provider);
      else await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, provider);
        return;
      }
      setError(authErrorMessage(code));
    }
  }, []);

  // Wipe the offline cache too, so the next person on this device sees nothing of ours.
  const signOut = useCallback(async () => {
    await firebaseSignOut(firebaseAuth());
    const db = firestore();
    await terminate(db);
    await clearIndexedDbPersistence(db).catch(() => {});
    // Full reload on purpose: the terminated Firestore instance cannot be reused in this page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signOut, error }), [status, user, signIn, signOut, error]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
