// Schema 2 -> 3: reservations with a count per person (see scripts/migration/reservations.mjs).
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/migrate-v3-reservations.mjs [--commit] [--backup=<file>]
//   default      dry run: shows what would change, writes nothing
//   --commit     write; every changed item is re-read and compared with the expected result afterwards
//   --backup=    required with --commit on production: a production backup < 24 h old (checksum verified)
// Idempotent: items already in schema 3 are left alone, so a second run changes nothing.
import { FieldValue } from 'firebase-admin/firestore';
import { runItemMigration } from './lib/item-migration.mjs';
import { expectedAfter, FROM_VERSION, migrateItemReservations, TO_VERSION } from './migration/reservations.mjs';

await runItemMigration({
  name: 'reservations',
  from: FROM_VERSION,
  to: TO_VERSION,
  migrate: migrateItemReservations,
  expectedAfter,
  toUpdate: change => ({ reservations: change.reservations, reservedFor: FieldValue.delete() }),
});
