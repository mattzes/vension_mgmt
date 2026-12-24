import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { HttpError, handle, requireUser } from '@/lib/serverAuth';

export const runtime = 'nodejs';

// DELETE: owner deletes the household with all freezers, prices and items, and unlinks all members.
export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ hid: string }> }) => {
  const user = await requireUser(req);
  const { hid } = await ctx.params;
  const db = adminDb();
  const ref = db.doc(`households/${hid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, 'Diesen Haushalt gibt es nicht.');
  if (snap.get('ownerId') !== user.uid) throw new HttpError(403, 'Nur der Besitzer kann den Haushalt löschen.');

  const members: string[] = snap.get('memberIds') ?? [];
  await db.recursiveDelete(ref);
  const batch = db.batch();
  for (const uid of members) batch.set(db.doc(`users/${uid}`), { householdIds: FieldValue.arrayRemove(hid) }, { merge: true });
  await batch.commit();
  const invites = await db.collection('invites').where('householdId', '==', hid).get();
  await Promise.all(invites.docs.map(d => d.ref.delete()));
  return NextResponse.json({ message: 'Haushalt gelöscht.' });
});
