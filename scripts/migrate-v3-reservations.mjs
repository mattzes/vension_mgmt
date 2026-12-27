// Schema 2 -> 3: reservations with a count per person (see scripts/migration/reservations.mjs).
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/migrate-v3-reservations.mjs [--commit] [--backup=<file>]
//   default      dry run: shows what would change, writes nothing
//   --commit     write; every changed item is re-read and compared with the expected result afterwards
//   --backup=    required with --commit on production: a production backup < 24 h old (checksum verified)
// Idempotent: items already in schema 3 are left alone, so a second run changes nothing.
import { writeFileSync, mkdirSync } from 'node:fs';
import { FieldValue } from 'firebase-admin/firestore';
import { initAdmin, PRODUCTION_PROJECT_ID } from './lib/admin.mjs';
import { requireFreshBackup } from './lib/backup-guard.mjs';
import { encode } from './lib/firestore-json.mjs';
import { expectedAfter, FROM_VERSION, migrateItemReservations, TO_VERSION } from './migration/reservations.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
for (const k of Object.keys(args)) if (!['commit', 'backup'].includes(k)) throw new Error(`Unknown option --${k}`);
const { db, projectId } = initAdmin();
const isProduction = projectId === PRODUCTION_PROJECT_ID;
const fail = msg => { console.error(`\n✖ ${msg}`); process.exit(1); };
console.log(`Target project: ${projectId}${isProduction ? '  (PRODUCTION)' : ''}`);

const plan = []; // { hid, version, items: [{ ref, before, change }] }
const errors = [];
let reserved = 0;
for (const h of (await db.collection('households').get()).docs) {
  const version = h.get('schemaVersion');
  if (!Number.isInteger(version) || version < FROM_VERSION) { errors.push(`${h.id}: unexpected schemaVersion ${version}`); continue; }
  const entry = { hid: h.id, ref: h.ref, version, items: [] };
  for (const d of (await h.ref.collection('items').get()).docs) {
    const { change, error } = migrateItemReservations(d.data());
    if (error) errors.push(`${h.id}/items/${d.id}: ${error}`);
    else if (change) { entry.items.push({ ref: d.ref, before: d.data(), change }); if (change.reservations.length) reserved++; }
  }
  if (version >= TO_VERSION && entry.items.length) errors.push(`${h.id}: schema ${TO_VERSION} but ${entry.items.length} items still in the old format`);
  plan.push(entry);
}

const todo = plan.filter(p => p.version === FROM_VERSION || p.items.length);
const itemCount = todo.reduce((n, p) => n + p.items.length, 0);
for (const p of plan) console.log(`  ${p.hid}  schema ${p.version} -> ${TO_VERSION}: ${p.items.length} items to convert`);
console.log(`\n${plan.length} households, ${itemCount} items to convert (${reserved} with a reservation), ${errors.length} errors`);
mkdirSync('backups', { recursive: true, mode: 0o700 });
const report = `backups/${projectId}_migration-v3-report-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
writeFileSync(report, JSON.stringify({ projectId, errors, households: plan.map(p => ({ id: p.hid, from: p.version, items: p.items.map(i => ({ id: i.ref.id, ...i.change })) })) }, null, 2), { mode: 0o600 });
console.log(`Report: ${report}`);
if (errors.length) { errors.forEach(e => console.log(`  ✖ ${e}`)); fail('Fix the errors above first; nothing was written.'); }
if (!todo.length) { console.log('\n✔ Already on schema 3, nothing to do.'); process.exit(0); }
if (!args.commit) { console.log('\nDry run only: nothing written. Re-run with --commit to write.'); process.exit(0); }
if (isProduction) { try { requireFreshBackup(args.backup, projectId); } catch (e) { fail(e.message); } }

// one batch per household: its items and its version bump land together or not at all
for (const p of todo) {
  for (let i = 0; i < p.items.length; i += 400) {
    const batch = db.batch();
    for (const it of p.items.slice(i, i + 400)) batch.update(it.ref, { reservations: it.change.reservations, reservedFor: FieldValue.delete() });
    if (i + 400 >= p.items.length) batch.update(p.ref, { schemaVersion: TO_VERSION });
    await batch.commit();
  }
  if (!p.items.length) await p.ref.update({ schemaVersion: TO_VERSION });
}
await db.doc('migrations/v3-reservations').set({ at: FieldValue.serverTimestamp(), households: todo.length, items: itemCount });

// verify: every converted item equals the expected document exactly; every household is on schema 3
let bad = 0;
for (const p of todo) {
  if ((await p.ref.get()).get('schemaVersion') !== TO_VERSION) { bad++; console.log(`  ✖ ${p.hid} not on schema ${TO_VERSION}`); }
  for (const it of p.items) {
    const now = (await it.ref.get()).data();
    if (JSON.stringify(encode(now)) !== JSON.stringify(encode(expectedAfter(it.before)))) { bad++; console.log(`  ✖ differs: ${it.ref.path}`); }
  }
}
if (bad) fail(`${bad} differences after migration.`);
console.log(`\n✔ Migrated and verified: ${todo.length} households, ${itemCount} items.`);
process.exit(0);
