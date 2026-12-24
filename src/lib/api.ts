'use client';
import { firebaseAuth } from './firebase';

// Calls one of our API routes with the current ID token. Throws Error(message) on failure.
export const api = async <T>(path: string, method: 'POST' | 'DELETE', body?: object): Promise<T> => {
  const token = await firebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error('Bitte melde dich an.');
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Keine Verbindung. Bitte versuche es erneut, wenn du online bist.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message ?? 'Das hat nicht geklappt.');
  return json as T;
};
