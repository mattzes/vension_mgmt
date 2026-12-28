// Schema 5 -> 6: animals.color (key of ANIMAL_COLORS in src/lib/animalColors.ts, or null).
// Existing animals get color: null (shown in the default text colour, as before). Lossless: nothing else changes.

export const FROM_VERSION = 5;
export const TO_VERSION = 6;

export const COLORS = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple', 'pink', 'brown'];

export const migrateAnimalColor = data => {
  if (typeof data.name !== 'string' || typeof data.parts !== 'object' || data.parts === null) return { change: null, error: 'not a v2 animal (name/parts missing)' };
  if ('color' in data) {
    if (data.color === null || COLORS.includes(data.color)) return { change: null };
    return { change: null, error: `unknown color ${JSON.stringify(data.color)}` };
  }
  return { change: { color: null } };
};

export const expectedAfter = data => ('color' in data ? data : { ...data, color: null });
