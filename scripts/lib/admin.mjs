// Shared firebase-admin setup for the maintenance scripts.
// Credentials come from the env file passed with --env-file (never hard-coded, never printed).
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export const PRODUCTION_PROJECT_ID = 'vension-mgmt';

export const initAdmin = (name = '[DEFAULT]') => {
  const projectId = process.env.NEXT_PUBLIC_PROJECT_ID;
  if (!projectId || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    throw new Error('Missing NEXT_PUBLIC_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY (pass --env-file=...)');
  }
  const app = initializeApp(
    {
      // snake_case on purpose: firebase-admin 13.0 forwards this object to google-auth-library,
      // which only understands the key-file field names (camelCase works for Firestore but not for Auth).
      credential: cert({
        type: 'service_account',
        project_id: projectId,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    },
    name
  );
  return { app, db: getFirestore(app), auth: getAuth(app), projectId };
};
