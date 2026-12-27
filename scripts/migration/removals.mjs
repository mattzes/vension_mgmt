// Schema 4 -> 5: new collection households/{hid}/removals (every take-out, sold or private).
// Additive: no existing document changes shape, so the migration only raises schemaVersion.
// Kept as a real migration so every household is on a known version (rules require 5 for new households).

export const FROM_VERSION = 4;
export const TO_VERSION = 5;

// Items are untouched; anything still on an older item shape is reported instead of guessed.
export const migrateItemForRemovals = data => {
  if (!Array.isArray(data.reservations) || typeof data.private !== 'boolean') return { change: null, error: 'item is not on schema 4 (run earlier migrations first)' };
  return { change: null };
};

export const expectedAfter = data => data;
