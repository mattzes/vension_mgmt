// Values and display formatting (German locale). Pure functions, unit-tested in format.test.ts.

export type ValueInput = { unit: 'weight' | 'count'; weightPerPackageG: number | null; count: number };

// Value of one item in cents, or null when it has no price (or a weight item has no weight).
// Weight items: price per kg × weight per package × count. Count items: price per piece × count.
// Keep in sync with itemValueCents in scripts/migration/transform.mjs.
export const itemValueCents = (item: ValueInput, priceCents: number | null | undefined): number | null => {
  if (priceCents === null || priceCents === undefined) return null;
  if (item.unit === 'count') return priceCents * item.count;
  if (item.weightPerPackageG === null) return null;
  return Math.round((priceCents * item.weightPerPackageG * item.count) / 1000);
};

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatEuro = (cents: number) => euro.format(cents / 100);

// For price inputs: 1250 -> "12,50"
export const centsToInput = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','));

const kg = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
export const formatWeight = (grams: number) => (grams < 1000 ? `${Math.round(grams)} g` : `${kg.format(grams / 1000)} kg`);

const month = new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric' });
export const formatMonth = (date: Date) => month.format(date);

// Date -> "YYYY-MM" for <input type="month">
export const toMonthInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// "3 × 500 g" / "12 Stück" / "2 × ? g"
export const formatQuantity = (item: ValueInput) => {
  if (item.unit === 'count') return `${item.count} Stück`;
  const w = item.weightPerPackageG === null ? '? g' : formatWeight(item.weightPerPackageG);
  return item.count === 1 ? w : `${item.count} × ${w}`;
};

// Reservations: how many packages are put aside / still free
export const reservedCount = (item: { reservations: { name?: string; count: number }[] }) => item.reservations.reduce((n, r) => n + r.count, 0);
export const freeCount = (item: { count: number; reservations: { name?: string; count: number }[] }) => Math.max(0, item.count - reservedCount(item));

// Total grams of weight items (count items have no reliable weight)
export const totalWeightG = (items: ValueInput[]) =>
  items.reduce((sum, i) => (i.unit === 'weight' && i.weightPerPackageG !== null ? sum + i.weightPerPackageG * i.count : sum), 0);
