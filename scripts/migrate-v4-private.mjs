// Schema 3 -> 4: items.private (see scripts/migration/private.mjs).
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/migrate-v4-private.mjs [--commit] [--backup=<file>]
//   default      dry run: shows what would change, writes nothing
//   --commit     write; every changed item is re-read and compared with the expected result afterwards
//   --backup=    required with --commit on production: a production backup < 24 h old (checksum verified)
// Idempotent; needs every household on schema 3 first (migrate-v3-reservations.mjs).
import { runItemMigration } from './lib/item-migration.mjs';
import { expectedAfter, FROM_VERSION, migrateItemPrivate, TO_VERSION } from './migration/private.mjs';

await runItemMigration({ name: 'private', from: FROM_VERSION, to: TO_VERSION, migrate: migrateItemPrivate, expectedAfter });
