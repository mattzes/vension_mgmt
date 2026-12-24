// "12,50" / "12.5" / "7 €" -> cents; "" -> null; invalid -> NaN
export const parseEuroToCents = (value: string): number | null => {
  const v = value.trim().replace(/\s|€/g, '').replace(',', '.');
  if (v === '') return null;
  if (!/^\d+(\.\d{0,2})?$/.test(v)) return NaN;
  return Math.round(Number(v) * 100);
};
