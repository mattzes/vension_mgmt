// Schema 2 -> 3: items.reservedFor (string | null) -> items.reservations ({ name, count }[]).
// Pure function, unit-tested in reservations.test.mjs. An old reservation always covered the whole
// entry, so it becomes one reservation for all packages: nothing is lost, nothing is invented.

export const FROM_VERSION = 2;
export const TO_VERSION = 3;

// Returns { change: { reservations } | null, error?: string } for one item's data.
export const migrateItemReservations = data => {
  const hasOld = Object.prototype.hasOwnProperty.call(data, 'reservedFor');
  const hasNew = Array.isArray(data.reservations);
  if (!hasOld && hasNew) return { change: null }; // already migrated
  if (hasOld && hasNew) return { change: null, error: 'item has both reservedFor and reservations' };
  const old = data.reservedFor;
  if (old !== undefined && old !== null && typeof old !== 'string') return { change: null, error: `invalid reservedFor ${JSON.stringify(old)}` };
  const name = typeof old === 'string' ? old.trim() : '';
  if (!name) return { change: { reservations: [] } };
  if (!Number.isInteger(data.count) || data.count < 1) return { change: null, error: `reserved item has invalid count ${data.count}` };
  return { change: { reservations: [{ name, count: data.count }] } };
};

// Expected item after migration, for verification
export const expectedAfter = data => {
  const { change } = migrateItemReservations(data);
  if (!change) return data;
  const { reservedFor: _drop, ...rest } = data;
  return { ...rest, ...change };
};
