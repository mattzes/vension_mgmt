// Restores a JSON backup (backup-firestore.mjs) into the target project, with the same document IDs
// and exact field types, then re-reads every restored document and compares it with the backup.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<target env> scripts/restore-firestore.mjs <backup.json> [--replace] [--commit]
//   --replace   first delete ALL existing top-level collections of the target (target = exact copy of the backup)
//   --commit    actually write (default: dry run that only shows what would happen)
//
// Safety: on production only a backup of production itself is accepted, and only with --yes-production.
// Note: Firestore sets createTime/updateTime itself; the backup's timestamps cannot be restored as metadata.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initAdmin, PRODUCTION_PROJECT_ID } from './lib/admin.mjs';
import { decode, encode } from './lib/firestore-json.mjs';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const replace = args.includes('--replace');
const commit = args.includes('--commit');
if (!file) throw new Error('Usage: restore-firestore.mjs <backup.json> [--replace] [--commit]');

const { db, projectId } = initAdmin();
const raw = readFileSync(file, 'utf8');
const expected = readFileSync(`${file}.sha256`, 'utf8').split(/\s+/)[0];
if (createHash('sha256').update(raw).digest('hex') !== expected) throw new Error('Backup checksum mismatch.');
const backup = JSON.parse(raw);

const fail = msg => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};
console.log(`Target: ${projectId}${projectId === PRODUCTION_PROJECT_ID ? '  (PRODUCTION)' : ''}`);
console.log(`Backup: ${file} (project ${backup.meta.projectId}, taken ${backup.meta.startedAt}, checksum ok)`);
if (projectId === PRODUCTION_PROJECT_ID) {
  if (backup.meta.projectId !== projectId) fail('Refusing to restore a backup of another project into production.');
  if (!args.includes('--yes-production')) fail('Target is production: add --yes-production.');
}

// flatten backup -> [{ path, data }]
const docs = [];
const walk = (collections, prefix) => {
  for (const [col, entries] of Object.entries(collections)) {
    for (const [id, d] of Object.entries(entries)) {
      const path = `${prefix}${col}/${id}`;
      docs.push({ path, data: d.data });
      if (d.subcollections) walk(d.subcollections, `${path}/`);
    }
  }
};
walk(backup.collections, '');

const existing = (await db.listCollections()).map(c => c.id);
console.log(`Backup holds ${docs.length} documents in: ${Object.keys(backup.collections).join(', ')}`);
console.log(`Target currently has collections: ${existing.join(', ') || '(none)'}`);
if (replace) console.log(`--replace: ALL of these would be deleted first.`);
else {
  const clash = [];
  for (const d of docs) if ((await db.doc(d.path).get()).exists) clash.push(d.path);
  if (clash.length) fail(`${clash.length} documents already exist (e.g. ${clash[0]}). Use --replace or restore into an empty project.`);
}
if (!commit) {
  console.log('\nDry run: nothing changed. Add --commit to restore.');
  process.exit(0);
}

if (replace) {
  for (const col of await db.listCollections()) {
    await db.recursiveDelete(col);
    console.log(`deleted collection ${col.id}`);
  }
}

const writer = db.bulkWriter();
for (const d of docs) writer.set(db.doc(d.path), decode(d.data, db));
await writer.close();
console.log(`wrote ${docs.length} documents`);

// verify: every document equals the backup exactly (after re-encoding)
let mismatches = 0;
for (const d of docs) {
  const snap = await db.doc(d.path).get();
  if (!snap.exists || JSON.stringify(encode(snap.data())) !== JSON.stringify(d.data)) {
    mismatches++;
    console.log(`  ✖ differs: ${d.path}`);
  }
}
const after = (await db.listCollections()).map(c => c.id).sort();
const wanted = Object.keys(backup.collections).sort();
if (replace && JSON.stringify(after) !== JSON.stringify(wanted)) {
  mismatches++;
  console.log(`  ✖ top-level collections are ${after.join(', ')}, expected ${wanted.join(', ')}`);
}
if (mismatches) fail(`${mismatches} differences after restore.`);
console.log(`✔ Restore verified: all ${docs.length} documents match the backup exactly.`);
process.exit(0);
