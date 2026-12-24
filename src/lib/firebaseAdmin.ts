import 'server-only';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const APP_NAME = 'vension-admin';

const adminApp = () =>
  getApps().find(a => a.name === APP_NAME) ??
  initializeApp(
    {
      // snake_case: the key-file field names google-auth-library expects (see scripts/lib/admin.mjs)
      credential: cert({
        type: 'service_account',
        project_id: process.env.NEXT_PUBLIC_PROJECT_ID,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      } as Parameters<typeof cert>[0]),
    },
    APP_NAME
  );

export const adminDb = () => getFirestore(adminApp());
export const adminAuth = () => getAuth(adminApp());
