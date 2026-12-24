import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { HttpError, handle, requireUser } from '@/lib/serverAuth';

export const runtime = 'nodejs';
const MAX_HOUSEHOLDS = 20;

// POST { code } -> { householdId, name }. Adds the caller as member (idempotent).
export const POST = handle(async req => {
  const user = await requireUser(req);
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  const normalized = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8) throw new HttpError(400, 'Der Einladungscode hat 8 Zeichen.');

  const db = adminDb();
  const result = await db.runTransaction(async tx => {
    const invite = await tx.get(db.doc(`invites/${normalized}`));
    if (!invite.exists) throw new HttpError(404, 'Diesen Einladungscode gibt es nicht.');
    if (invite.get('expiresAt').toMillis() < Date.now()) throw new HttpError(410, 'Diese Einladung ist abgelaufen.');
    const hid = invite.get('householdId') as string;
    const householdRef = db.doc(`households/${hid}`);
    const household = await tx.get(householdRef);
    if (!household.exists) throw new HttpError(410, 'Diesen Haushalt gibt es nicht mehr.');
    const userRef = db.doc(`users/${user.uid}`);
    const userDoc = await tx.get(userRef);
    const ids: string[] = userDoc.get('householdIds') ?? [];
    if (!ids.includes(hid) && ids.length >= MAX_HOUSEHOLDS) throw new HttpError(409, 'Du bist bereits in zu vielen Haushalten.');

    tx.update(householdRef, {
      memberIds: FieldValue.arrayUnion(user.uid),
      [`memberProfiles.${user.uid}`]: { displayName: user.name ?? null, photoURL: user.picture ?? null },
    });
    tx.set(userRef, { householdIds: FieldValue.arrayUnion(hid), activeHouseholdId: hid }, { merge: true });
    return { householdId: hid, name: household.get('name') as string };
  });
  return NextResponse.json(result);
});
