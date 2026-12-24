// Lossless JSON encoding of Firestore values (used by backup, restore and migration).
import { Timestamp, GeoPoint, DocumentReference } from 'firebase-admin/firestore';

export const encode = v => {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Timestamp) return { __type: 'timestamp', seconds: v.seconds, nanoseconds: v.nanoseconds };
  if (v instanceof GeoPoint) return { __type: 'geopoint', latitude: v.latitude, longitude: v.longitude };
  if (v instanceof DocumentReference) return { __type: 'ref', path: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __type: 'bytes', base64: Buffer.from(v).toString('base64') };
  if (Array.isArray(v)) return v.map(encode);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
};

// db is only needed to rebuild DocumentReferences.
export const decode = (v, db) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(x => decode(x, db));
  switch (v.__type) {
    case 'timestamp':
      return new Timestamp(v.seconds, v.nanoseconds);
    case 'geopoint':
      return new GeoPoint(v.latitude, v.longitude);
    case 'ref':
      return db.doc(v.path);
    case 'bytes':
      return Buffer.from(v.base64, 'base64');
    default:
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x, db)]));
  }
};
