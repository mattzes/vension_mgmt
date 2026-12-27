// Schema 3 -> 4: items get `private: boolean` (kept for the household, not for sale).
// Pure function, unit-tested in private.test.mjs. Every existing entry was for sale, so it becomes
// private: false; nothing else changes.

export const FROM_VERSION = 3;
export const TO_VERSION = 4;

// Returns { change: { private } | null, error?: string } for one item's data.
export const migrateItemPrivate = data => {
  if (Object.prototype.hasOwnProperty.call(data, 'private')) {
    if (typeof data.private !== 'boolean') return { change: null, error: `invalid private ${JSON.stringify(data.private)}` };
    if (data.private && Array.isArray(data.reservations) && data.reservations.length) return { change: null, error: 'private item with reservations' };
    return { change: null }; // already migrated
  }
  if (!Array.isArray(data.reservations)) return { change: null, error: 'item is not on schema 3 (no reservations list)' };
  return { change: { private: false } };
};

// Expected item after migration, for verification
export const expectedAfter = data => {
  const { change } = migrateItemPrivate(data);
  return change ? { ...data, ...change } : data;
};
