// v1 -> v2 migration (households). Dry run by default; writes only with --commit.
// Never modifies or deletes the v1 collections (freezer, item, animalParts).
//
// Usage:
//   node --require ./scripts/lib/node26-compat.cjs --env-file=<target env> scripts/migrate-v2.mjs [options]
//
// Options:
//   --source=firestore         read v1 from the target project itself (default; this is the production run)
//   --source=<backup.json>     read v1 from a backup file (e.g. to test with a prod copy in dev)
//   --owner-map=a:b[,c:d]      v1 owner uid -> v2 owner uid (use __no_owner__ for docs without userId)
//   --anonymize                replace "reservedFor" names with "Person N" (for copies outside production)
//   --commit                   actually write
//   --force                    overwrite households that already exist (only before cutover!)
//   --backup=<backup.json>     required for --commit on production: a backup of production < 24 h old
//   --reset                    delete all migrated households + their user links, then exit (refused on production)

import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { initAdmin, PRODUCTION_PROJECT_ID } from './lib/admin.mjs';
import { decode } from './lib/firestore-json.mjs';
import { transformV1 } from './migration/transform.mjs';
import { loadFromBackup, loadFromFirestore } from './migration/source.mjs';

const args = Object.fromEntries(
  process.argv.slice(2).map(a => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
  })
);
const known = ['source', 'owner-map', 'anonymize', 'commit', 'force', 'backup', 'reset'];
for (const k of Object.keys(args)) if (!known.includes(k)) throw new Error(`Unknown option --${k}`);

const { db, projectId } = initAdmin();
const isProduction = projectId === PRODUCTION_PROJECT_ID;
const log = (...a) => console.log(...a);
const fail = msg => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};
log(`Target project: ${projectId}${isProduction ? '  (PRODUCTION)' : ''}`);

// ---------------------------------------------------------------- reset (dev only)
if (args.reset) {
  if (isProduction) fail('--reset is refused on production.');
  const snap = await db.collection('households').get();
  const migrated = snap.docs.filter(d => d.data().migratedFrom);
  for (const d of migrated) {
    await db.recursiveDelete(d.ref);
    log(`deleted household ${d.id}`);
  }
  const ids = new Set(migrated.map(d => d.id));
  for (const u of (await db.collection('users').get()).docs) {
    const data = u.data();
    const remaining = (data.householdIds ?? []).filter(h => !ids.has(h));
    if (remaining.length !== (data.householdIds ?? []).length) {
      await u.ref.set(
        { householdIds: remaining, activeHouseholdId: ids.has(data.activeHouseholdId) ? remaining[0] ?? null : data.activeHouseholdId ?? null },
        { merge: true }
      );
      log(`unlinked user ${u.id}`);
    }
  }
  await db.doc('migrations/v2').delete();
  log(`Reset done: ${migrated.length} migrated households removed. v1 data untouched.`);
  process.exit(0);
}

// ---------------------------------------------------------------- load source
const source = args.source && args.source !== true ? args.source : 'firestore';
let v1;
if (source === 'firestore') {
  v1 = await loadFromFirestore(db);
  log(`Source: live v1 collections of ${projectId}`);
} else {
  const b = loadFromBackup(source);
  v1 = b.v1;
  log(`Source: backup ${source} (project ${b.projectId}, taken ${b.takenAt}, checksum ${b.checksum})`);
  if (isProduction && b.projectId !== projectId) fail(`Refusing to write a backup of "${b.projectId}" into production.`);
}
log(`v1 docs: ${v1.freezer.length} freezers, ${v1.item.length} items, ${v1.animalParts.length} animalParts`);

const ownerMap = {};
if (typeof args['owner-map'] === 'string') {
  for (const pair of args['owner-map'].split(',')) {
    const [from, to] = pair.split(':');
    if (!from || !to) fail(`Invalid --owner-map entry "${pair}"`);
    ownerMap[from] = to;
  }
}

// ---------------------------------------------------------------- transform
const now = new Date().toISOString();
const { households, users, report } = transformV1(v1, { ownerMap, anonymize: Boolean(args.anonymize), now });

mkdirSync('backups', { recursive: true, mode: 0o700 });
const reportFile = `backups/${projectId}_migration-report-${now.replace(/[:.]/g, '-')}.json`;
writeFileSync(reportFile, JSON.stringify({ projectId, source, ownerMap, now, report, households: households.map(h => ({ id: h.id, v1Owner: h.v1Owner, ownerId: h.doc.ownerId, freezers: h.freezers.length, animals: h.animals.length, items: h.items.length })) }, null, 2), { mode: 0o600 });

log('\nPlanned households:');
for (const h of households) {
  const parts = h.animals.reduce((n, a) => n + Object.keys(a.doc.parts).length, 0);
  const owner = h.doc.ownerId === h.v1Owner ? '' : ` (mapped from …${h.v1Owner.slice(-4)})`;
  log(`  ${h.id}  owner …${h.doc.ownerId.slice(-4)}${owner}: ${h.freezers.length} freezers, ${h.animals.length} animals / ${parts} parts, ${h.items.length} items`);
}
log(`\nReport: ${report.errors.length} errors, ${report.warnings.length} warnings, ${report.skipped.length} skipped  ->  ${reportFile}`);
for (const e of report.errors) log('  ERROR', JSON.stringify(e));
for (const s of report.skipped) log('  skipped', JSON.stringify(s));
const warnCounts = report.warnings.reduce((m, w) => ((m[w.msg] = (m[w.msg] ?? 0) + 1), m), {});
for (const [msg, n] of Object.entries(warnCounts)) log(`  warning ×${n}: ${msg}`);

const totalItems = households.reduce((n, h) => n + h.items.length, 0);
const totalFreezers = households.reduce((n, h) => n + h.freezers.length, 0);
if (totalItems !== v1.item.length || totalFreezers !== v1.freezer.length) {
  report.errors.push({ msg: `count mismatch: items ${totalItems}/${v1.item.length}, freezers ${totalFreezers}/${v1.freezer.length}` });
  log(`  ERROR count mismatch: items ${totalItems}/${v1.item.length}, freezers ${totalFreezers}/${v1.freezer.length}`);
}

if (report.errors.length) fail('Errors found: nothing written. Fix the data or the mapping first.');
if (!args.commit) {
  log('\nDry run only: nothing written. Re-run with --commit to write.');
  process.exit(0);
}

// ---------------------------------------------------------------- safety checks before writing
if (isProduction) {
  if (typeof args.backup !== 'string') fail('--commit on production requires --backup=<fresh production backup>.');
  const raw = readFileSync(args.backup, 'utf8');
  const b = JSON.parse(raw);
  if (b.meta?.projectId !== projectId) fail(`--backup is from "${b.meta?.projectId}", not "${projectId}".`);
  const ageH = (Date.now() - Date.parse(b.meta.startedAt)) / 36e5;
  if (!(ageH < 24)) fail(`--backup is ${ageH.toFixed(1)} h old; take a fresh backup first.`);
  const expected = readFileSync(`${args.backup}.sha256`, 'utf8').split(/\s+/)[0];
  if (createHash('sha256').update(raw).digest('hex') !== expected) fail('--backup checksum mismatch.');
  if (args.force) fail('--force is refused on production.');
  log(`Backup check ok (${ageH.toFixed(1)} h old).`);
}

const existing = [];
for (const h of households) if ((await db.doc(`households/${h.id}`).get()).exists) existing.push(h.id);
if (existing.length && !args.force) fail(`Households already exist: ${existing.join(', ')}. Use --force (non-production) or --reset first.`);

// ---------------------------------------------------------------- write
const writer = db.bulkWriter();
let writes = 0;
const set = (path, data) => {
  writes++;
  writer.set(db.doc(path), decode(data, db));
};
for (const h of households) {
  set(`households/${h.id}`, h.doc);
  for (const f of h.freezers) set(`households/${h.id}/freezers/${f.id}`, f.doc);
  for (const a of h.animals) set(`households/${h.id}/animals/${a.id}`, a.doc);
  for (const i of h.items) set(`households/${h.id}/items/${i.id}`, i.doc);
}
await writer.close();

for (const [uid, hids] of Object.entries(users)) {
  const ref = db.doc(`users/${uid}`);
  const current = (await ref.get()).data() ?? {};
  await ref.set({ householdIds: FieldValue.arrayUnion(...hids), activeHouseholdId: current.activeHouseholdId ?? hids[0] }, { merge: true });
  writes++;
}

await db.doc('migrations/v2').set({
  lastRunAt: new Date(now),
  source: source === 'firestore' ? 'firestore' : `backup:${source.split('/').pop()}`,
  anonymized: Boolean(args.anonymize),
  households: households.map(h => ({ id: h.id, freezers: h.freezers.length, animals: h.animals.length, items: h.items.length })),
});

log(`\n✔ Wrote ${writes} documents. v1 collections untouched. Next: scripts/verify-v2.mjs with the same --source.`);
process.exit(0);
