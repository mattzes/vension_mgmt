// Full, lossless JSON backup of the Firestore database. READ-ONLY against Firestore.
// Walks every top-level collection and all subcollections recursively.
// Special Firestore types are tagged (see lib/firestore-json.mjs) so they can be recreated exactly.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/backup-firestore.mjs [outDir=backups]

import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { initAdmin } from './lib/admin.mjs';
import { encode } from './lib/firestore-json.mjs';

const { db, projectId } = initAdmin();

const counts = {};
const dumpCollection = async colRef => {
  const snap = await colRef.get();
  const docs = {};
  for (const doc of snap.docs) {
    const subcollections = {};
    for (const sub of await doc.ref.listCollections()) subcollections[sub.id] = await dumpCollection(sub);
    docs[doc.id] = {
      data: encode(doc.data()),
      createTime: doc.createTime?.toDate().toISOString(),
      updateTime: doc.updateTime?.toDate().toISOString(),
      ...(Object.keys(subcollections).length ? { subcollections } : {}),
    };
  }
  const pattern = colRef.path.replace(/\/[^/]+\//g, '/*/');
  counts[pattern] = (counts[pattern] ?? 0) + snap.size;
  return docs;
};

const outDir = process.argv[2] ?? 'backups';
const startedAt = new Date();
const collections = {};
for (const col of await db.listCollections()) collections[col.id] = await dumpCollection(col);

const backup = {
  meta: { projectId, startedAt: startedAt.toISOString(), finishedAt: new Date().toISOString(), counts },
  collections,
};

mkdirSync(outDir, { recursive: true, mode: 0o700 });
const file = join(outDir, `${projectId}_firestore-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`);
const json = JSON.stringify(backup, null, 2);
writeFileSync(file, json, { mode: 0o600 });
chmodSync(file, 0o600);
const sha = createHash('sha256').update(json).digest('hex');
writeFileSync(`${file}.sha256`, `${sha}  ${file.split('/').pop()}\n`, { mode: 0o600 });

console.log(`Backup written: ${file}`);
console.log(`SHA-256: ${sha}`);
console.log('Document counts:', counts);
process.exit(0);
