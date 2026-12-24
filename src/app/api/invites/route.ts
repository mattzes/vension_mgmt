import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { HttpError, handle, requireUser } from '@/lib/serverAuth';

export const runtime = 'nodejs';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const VALID_DAYS = 7;

// POST { householdId } -> { code, expiresAt }. Only the owner can invite. Codes can be used by
// several people until they expire.
export const POST = handle(async req => {
  const user = await requireUser(req);
  const { householdId } = (await req.json().catch(() => ({}))) as { householdId?: string };
  if (!householdId) throw new HttpError(400, 'Kein Haushalt angegeben.');
  const db = adminDb();
  const household = await db.doc(`households/${householdId}`).get();
  if (!household.exists || household.get('ownerId') !== user.uid) throw new HttpError(403, 'Nur der Besitzer kann einladen.');

  const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const expiresAt = Timestamp.fromMillis(Date.now() + VALID_DAYS * 864e5);
  await db.doc(`invites/${code}`).create({ householdId, createdBy: user.uid, createdAt: Timestamp.now(), expiresAt });
  return NextResponse.json({ code, expiresAt: expiresAt.toDate().toISOString() }, { status: 201 });
});
