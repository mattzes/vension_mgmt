// v2 data model (Firestore) and form validation. German messages are shown to the user as-is.
//
// users/{uid}                         UserDoc
// households/{hid}                    Household
// households/{hid}/freezers/{fid}     Freezer
// households/{hid}/animals/{aid}      Animal (parts keyed by stable partId)
// households/{hid}/items/{iid}        Item
// invites/{code}                      server only
//
// Money is stored in integer cents, weights in integer grams.
//
// Schema versions (households/{hid}.schemaVersion). Every change to the stored shape needs a migration
// script in scripts/ and a version bump; see CLAUDE.md "Data structure changes".
//   2  v1 -> v2 (scripts/migrate-v2.mjs)
//   3  items.reservedFor: string | null  ->  items.reservations: { name, count }[]  (scripts/migrate-v3-reservations.mjs)
//   4  items.private: boolean, kept for the household, not for sale (scripts/migrate-v4-private.mjs)
//   5  new collection households/{hid}/removals: every take-out, sold or private (scripts/migrate-v5-removals.mjs)
//   6  animals.color: AnimalColor key | null, colours the animal name in lists (scripts/migrate-v6-animal-color.mjs)
import { z } from 'zod';
import { parseEuroToCents } from './price';
import type { AnimalColor } from './animalColors';
import type { Timestamp } from 'firebase/firestore';

export type MemberProfile = { displayName: string | null; photoURL: string | null };

export type UserDoc = {
  householdIds?: string[];
  activeHouseholdId?: string | null;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
};

export type Household = {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  memberProfiles?: Record<string, MemberProfile>;
  schemaVersion: number;
};

export const SCHEMA_VERSION = 6;

export type Freezer = { id: string; name: string; drawerCount: number; sortOrder: number };

export type Part = { name: string; priceCents: number | null };
export type Animal = { id: string; name: string; color: AnimalColor | null; parts: Record<string, Part> };

export type Unit = 'weight' | 'count';

// One take-out: sold (priceCents = total received) or used privately (priceCents = null).
// valueCents is the stored value of these packages at the time (price list), for private-use stats.
// Names and package data are copied, so the record survives renames and the item being used up.
export type RemovalKind = 'sold' | 'private';
export type Removal = {
  id: string;
  kind: RemovalKind;
  count: number;
  priceCents: number | null;
  valueCents: number | null;
  buyer: string | null;
  itemId: string;
  freezerId: string;
  animalId: string;
  partId: string;
  animalName: string;
  partName: string;
  unit: Unit;
  weightPerPackageG: number | null;
  at: Timestamp;
  createdBy: string;
};
export type Item = {
  id: string;
  freezerId: string;
  drawer: number | null;
  animalId: string;
  partId: string;
  unit: Unit;
  weightPerPackageG: number | null;
  count: number;
  frozenAt: Timestamp;
  // packages put aside for someone; the sum never exceeds count, the rest is free
  reservations: Reservation[];
  // kept for the household: not for sale, so no value and no reservations
  private: boolean;
  createdBy: string;
};

export type Reservation = { name: string; count: number };
export const MAX_RESERVATIONS = 20;

export const MAX_DRAWERS = 50;

// ---------------------------------------------------------------- forms
// Form values arrive as strings from inputs; the schemas parse and validate them.

const name = (what: string) =>
  z.string().trim().min(1, `Bitte gib ${what} an.`).max(60, 'Bitte höchstens 60 Zeichen.');

export const householdNameSchema = name('einen Namen');

export const freezerFormSchema = z.object({
  name: name('einen Namen'),
  drawerCount: z.coerce
    .number('Bitte gib eine Anzahl an.')
    .int('Bitte gib eine ganze Zahl an.')
    .min(0, 'Die Anzahl darf nicht negativ sein.')
    .max(MAX_DRAWERS, `Höchstens ${MAX_DRAWERS} Schubladen.`),
});

export const priceSchema = z
  .string()
  .transform(parseEuroToCents)
  .refine(v => v === null || Number.isFinite(v), 'Bitte gib einen Preis wie 12,50 an.');

export const partFormSchema = z.object({
  name: name('eine Fleischart'),
  price: priceSchema,
});

export const animalFormSchema = z.object({ name: name('eine Tierart') });

export const itemFormSchema = z
  .object({
    freezerId: z.string().min(1, 'Bitte wähle eine Truhe.'),
    drawer: z.number().int().min(1).max(MAX_DRAWERS).nullable(),
    animalId: z.string().min(1, 'Bitte wähle eine Tierart.'),
    partId: z.string().min(1, 'Bitte wähle eine Fleischart.'),
    unit: z.enum(['weight', 'count']),
    weight: z.string(),
    count: z.coerce.number('Bitte gib eine Anzahl an.').int('Bitte gib eine ganze Zahl an.').min(1, 'Mindestens 1.').max(10000),
    month: z.string().regex(/^\d{4}-\d{2}$/, 'Bitte wähle einen Monat.'),
    reservations: z
      .array(z.object({ name: name('einen Namen'), count: z.number().int().min(1, 'Mindestens 1.') }))
      .max(MAX_RESERVATIONS, `Höchstens ${MAX_RESERVATIONS} Reservierungen.`),
    private: z.boolean(),
  })
  .transform((v, ctx) => {
    // same name twice -> one reservation
    const merged = new Map<string, Reservation>();
    for (const r of v.reservations) {
      const key = r.name.toLocaleLowerCase('de');
      const prev = merged.get(key);
      merged.set(key, prev ? { name: prev.name, count: prev.count + r.count } : { name: r.name, count: r.count });
    }
    const reservations = [...merged.values()];
    if (v.private && reservations.length) {
      ctx.addIssue({ code: 'custom', path: ['private'], message: 'Private Einträge können nicht reserviert sein. Entferne erst die Reservierungen.' });
      return z.NEVER;
    }
    const reserved = reservations.reduce((n, r) => n + r.count, 0);
    if (reserved > v.count) {
      ctx.addIssue({
        code: 'custom',
        path: ['reservations'],
        message: `Reserviert sind ${reserved}, es sind aber nur ${v.count} ${v.unit === 'count' ? 'Stück' : 'Pakete'} da.`,
      });
      return z.NEVER;
    }
    let weightPerPackageG: number | null = null;
    const w = v.weight.trim().replace(',', '.');
    if (w !== '') {
      const n = Number(w);
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({ code: 'custom', path: ['weight'], message: 'Bitte gib ein Gewicht in Gramm an.' });
        return z.NEVER;
      }
      weightPerPackageG = Math.round(n);
    } else if (v.unit === 'weight') {
      ctx.addIssue({ code: 'custom', path: ['weight'], message: 'Bitte gib ein Gewicht in Gramm an.' });
      return z.NEVER;
    }
    const [year, month] = v.month.split('-').map(Number);
    return {
      freezerId: v.freezerId,
      drawer: v.drawer,
      animalId: v.animalId,
      partId: v.partId,
      unit: v.unit,
      weightPerPackageG,
      count: v.count,
      frozenAt: new Date(year, month - 1, 1),
      reservations,
      private: v.private,
    };
  });

export type ItemFormInput = z.input<typeof itemFormSchema>;
export type ItemFormOutput = z.output<typeof itemFormSchema>;

// zod error -> { field: message } (first message per field)
export const fieldErrors = (error: z.ZodError): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
};
