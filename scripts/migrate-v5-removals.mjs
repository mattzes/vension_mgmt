// Schema 4 -> 5: removals collection (see scripts/migration/removals.mjs). Only bumps schemaVersion.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/migrate-v5-removals.mjs [--commit] [--backup=<file>]
//   default      dry run: shows what would change, writes nothing
//   --commit     write the version bump and verify it
//   --backup=    required with --commit on production: a production backup < 24 h old (checksum verified)
// Idempotent; needs every household on schema 4 first (migrate-v4-private.mjs).
import { runItemMigration } from './lib/item-migration.mjs';
import { expectedAfter, FROM_VERSION, migrateItemForRemovals, TO_VERSION } from './migration/removals.mjs';

await runItemMigration({ name: 'removals', from: FROM_VERSION, to: TO_VERSION, migrate: migrateItemForRemovals, expectedAfter });
