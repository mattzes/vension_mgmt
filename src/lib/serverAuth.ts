import 'server-only';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { NextResponse } from 'next/server';
import { adminAuth } from './firebaseAdmin';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

// Verifies the Firebase ID token from "Authorization: Bearer <token>" (Node runtime, no middleware).
export const requireUser = async (req: Request): Promise<DecodedIdToken> => {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, 'Bitte melde dich an.');
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.');
  }
};

// Wraps a route handler: HttpError -> JSON { message } with its status, anything else -> 500.
export const handle =
  <A extends unknown[]>(fn: (req: Request, ...args: A) => Promise<Response>) =>
  async (req: Request, ...args: A) => {
    try {
      return await fn(req, ...args);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ message: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ message: 'Ein unerwarteter Fehler ist aufgetreten.' }, { status: 500 });
    }
  };
