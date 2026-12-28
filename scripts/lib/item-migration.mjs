// Shared runner for document-level schema migrations of one household subcollection (default: items;
// one household = one schema version).
// Dry run by default; --commit writes; --backup=<file> is required with --commit on production.
// Idempotent: households already on `to` (or later) are left alone unless they still hold old items.
// Writes a report to backups/, then re-reads every changed item and compares it with expectedAfter().
import { writeFileSync, mkdirSync } from 'node:fs';
import { FieldValue } from 'firebase-admin/firestore';
import { initAdmin, PRODUCTION_PROJECT_ID } from './admin.mjs';
import { requireFreshBackup } from './backup-guard.mjs';
import { encode } from './firestore-json.mjs';

// migrate(data) -> { change: object | null, error?: string }; toUpdate(change) -> Firestore update data
export const runItemMigration = async ({ name, from, to, migrate, expectedAfter, toUpdate = change => change, collection = 'items' }) => {
  const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
  for (const k of Object.keys(args)) if (!['commit', 'backup'].includes(k)) throw new Error(`Unknown option --${k}`);
  const { db, projectId } = initAdmin();
  const isProduction = projectId === PRODUCTION_PROJECT_ID;
  const fail = msg => { console.error(`\n✖ ${msg}`); process.exit(1); };
  console.log(`Target project: ${projectId}${isProduction ? '  (PRODUCTION)' : ''}\nMigration: ${name} (schema ${from} -> ${to}, ${collection})`);

  const plan = [];
  const errors = [];
  for (const h of (await db.collection('households').get()).docs) {
    const version = h.get('schemaVersion');
    if (!Number.isInteger(version) || version < from) { errors.push(`${h.id}: schemaVersion ${version}, run the earlier migrations first`); continue; }
    const entry = { hid: h.id, ref: h.ref, version, items: [] };
    for (const d of (await h.ref.collection(collection).get()).docs) {
      const { change, error } = migrate(d.data());
      if (error) errors.push(`${h.id}/${collection}/${d.id}: ${error}`);
      else if (change) entry.items.push({ ref: d.ref, before: d.data(), change });
    }
    if (version >= to && entry.items.length) errors.push(`${h.id}: schema ${version} but ${entry.items.length} ${collection} still in the old format`);
    plan.push(entry);
  }

  const todo = plan.filter(p => p.version === from || p.items.length);
  const itemCount = todo.reduce((n, p) => n + p.items.length, 0);
  for (const p of plan) console.log(`  ${p.hid}  schema ${p.version}${p.version === from ? ` -> ${to}` : ''}: ${p.items.length} ${collection} to convert`);
  console.log(`\n${plan.length} households, ${itemCount} ${collection} to convert, ${errors.length} errors`);
  mkdirSync('backups', { recursive: true, mode: 0o700 });
  const report = `backups/${projectId}_migration-v${to}-report-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(report, JSON.stringify({ projectId, name, errors, households: plan.map(p => ({ id: p.hid, from: p.version, items: p.items.map(i => ({ id: i.ref.id, ...i.change })) })) }, null, 2), { mode: 0o600 });
  console.log(`Report: ${report}`);
  if (errors.length) { errors.forEach(e => console.log(`  ✖ ${e}`)); fail('Fix the errors above first; nothing was written.'); }
  if (!todo.length) { console.log(`\n✔ Already on schema ${to} or later, nothing to do.`); process.exit(0); }
  if (!args.commit) { console.log('\nDry run only: nothing written. Re-run with --commit to write.'); process.exit(0); }
  if (isProduction) { try { requireFreshBackup(args.backup, projectId); } catch (e) { fail(e.message); } }

  // batches per household; the version bump goes into the last one, so it only lands with the items
  for (const p of todo) {
    for (let i = 0; i < p.items.length; i += 400) {
      const batch = db.batch();
      for (const it of p.items.slice(i, i + 400)) batch.update(it.ref, toUpdate(it.change));
      if (i + 400 >= p.items.length && p.version < to) batch.update(p.ref, { schemaVersion: to });
      await batch.commit();
    }
    if (!p.items.length && p.version < to) await p.ref.update({ schemaVersion: to });
  }
  await db.doc(`migrations/v${to}-${name}`).set({ at: FieldValue.serverTimestamp(), households: todo.length, collection, docs: itemCount });

  let bad = 0;
  for (const p of todo) {
    if ((await p.ref.get()).get('schemaVersion') < to) { bad++; console.log(`  ✖ ${p.hid} not on schema ${to}`); }
    for (const it of p.items) {
      const now = (await it.ref.get()).data();
      if (JSON.stringify(encode(now)) !== JSON.stringify(encode(expectedAfter(it.before)))) { bad++; console.log(`  ✖ differs: ${it.ref.path}`); }
    }
  }
  if (bad) fail(`${bad} differences after migration.`);
  console.log(`\n✔ Migrated and verified: ${todo.length} households, ${itemCount} ${collection}.`);
  process.exit(0);
};
