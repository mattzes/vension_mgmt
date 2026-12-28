// Schema 5 -> 6: animals.color (see scripts/migration/animal-color.mjs). Existing animals get color: null.
//
// Usage: node --require ./scripts/lib/node26-compat.cjs --env-file=<env> scripts/migrate-v6-animal-color.mjs [--commit] [--backup=<file>]
//   default      dry run: shows what would change, writes nothing
//   --commit     write and verify every changed animal
//   --backup=    required with --commit on production: a production backup < 24 h old (checksum verified)
// Idempotent; needs every household on schema 5 first (migrate-v5-removals.mjs).
import { runItemMigration } from './lib/item-migration.mjs';
import { expectedAfter, FROM_VERSION, migrateAnimalColor, TO_VERSION } from './migration/animal-color.mjs';

await runItemMigration({ name: 'animal-color', collection: 'animals', from: FROM_VERSION, to: TO_VERSION, migrate: migrateAnimalColor, expectedAfter });
