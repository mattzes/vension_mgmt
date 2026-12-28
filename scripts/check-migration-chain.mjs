// Offline rehearsal of the whole migration path on a backup: v1 -> v2 (transform.mjs) -> every later
// migration (migration/chain.mjs), then checks every document against the current shape. Reads only the
// backup file, never Firestore, writes nothing, prints counts only (no names or contents).
//
// Usage: node scripts/check-migration-chain.mjs <backup.json>
import { readFileSync } from 'node:fs';
import { loadFromBackup } from './migration/source.mjs';
import { transformV1 } from './migration/transform.mjs';
import { applyChain, checkHousehold, MIGRATIONS } from './migration/chain.mjs';
import { COLORS } from './migration/animal-color.mjs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/check-migration-chain.mjs <backup.json>');
const schemaVersion = Number(readFileSync('src/lib/schema.ts', 'utf8').match(/export const SCHEMA_VERSION = (\d+);/)[1]);
const { projectId, takenAt, checksum, v1 } = loadFromBackup(file);
console.log(`Backup of ${projectId} from ${takenAt}, checksum ${checksum}`);
console.log(`v1: ${v1.freezer.length} freezers, ${v1.item.length} items, ${v1.animalParts.length} price docs`);

const { households, report } = transformV1(v1);
console.log(`v1 -> v2: ${households.length} households, ${report.errors.length} errors, ${report.warnings.length} warnings`);
const problems = report.errors.map(e => `transform: ${e.message ?? JSON.stringify(e)}`);

let items = 0, freezers = 0, animals = 0, reserved = 0;
for (const h of households) {
  const { household, errors } = applyChain(h);
  problems.push(...errors.map(e => `${h.id} ${e}`), ...checkHousehold(household, { colors: COLORS, schemaVersion }).map(e => `${h.id}/${e}`));
  // lossless: every v1 reservation is now a reservation of the whole entry, nothing else changed in number
  const before = h.items.filter(i => i.doc.reservedFor).length;
  const after = household.items.filter(i => i.doc.reservations.length === 1 && i.doc.reservations[0].count === i.doc.count).length;
  if (before !== after) problems.push(`${h.id}: ${before} reservations before, ${after} after`);
  if (household.items.length !== h.items.length || household.animals.length !== h.animals.length) problems.push(`${h.id}: document count changed`);
  items += household.items.length; freezers += household.freezers.length; animals += household.animals.length; reserved += after;
}
const v1Items = v1.item.length;
if (items !== v1Items) problems.push(`${v1Items} v1 items, ${items} after the chain`);
console.log(`v2 -> v${schemaVersion} (${MIGRATIONS.map(m => m.name).join(', ')}): ${freezers} freezers, ${animals} animals, ${items} items (${reserved} reserved)`);
if (problems.length) {
  console.log(`\n✖ ${problems.length} problems:`);
  problems.slice(0, 50).forEach(p => console.log(`  ${p}`));
  process.exit(1);
}
console.log(`\n✔ Every document ends up in the schema ${schemaVersion} shape the app and firestore.rules expect.`);
