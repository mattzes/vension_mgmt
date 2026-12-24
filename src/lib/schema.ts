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
import { z } from 'zod';
import { parseEuroToCents } from './price';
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
  schemaVersion: 2;
};

export type Freezer = { id: string; name: string; drawerCount: number; sortOrder: number };

export type Part = { name: string; priceCents: number | null };
export type Animal = { id: string; name: string; parts: Record<string, Part> };

export type Unit = 'weight' | 'count';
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
  reservedFor: string | null;
  createdBy: string;
};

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
    .min(1, 'Mindestens 1 Schublade.')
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
    reservedFor: z.string().trim().max(255, 'Bitte höchstens 255 Zeichen.'),
  })
  .transform((v, ctx) => {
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
      reservedFor: v.reservedFor === '' ? null : v.reservedFor,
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
