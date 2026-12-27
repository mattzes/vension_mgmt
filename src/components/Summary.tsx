'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useLookup } from '@/hooks/useLookup';
import { formatEuro, formatWeight, totalWeightG } from '@/lib/format';
import type { Item } from '@/lib/schema';

// Value of a set of items twice: what is for sale (private entries excluded) and everything.
export const useItemValues = () => {
  const lookup = useLookup();
  return (items: Item[]) => {
    let saleCents = 0;
    let totalCents = 0;
    let saleUnpriced = 0;
    let totalUnpriced = 0;
    for (const i of items) {
      const v = lookup.value(i);
      if (v === null) totalUnpriced++;
      else totalCents += v;
      if (i.private) continue;
      if (v === null) saleUnpriced++;
      else saleCents += v;
    }
    return { saleCents, totalCents, saleUnpriced, totalUnpriced };
  };
};

const unpricedHint = (n: number) => (n ? `${n} ohne Preis` : undefined);

// Packages, weight, value for sale and total value (incl. private) of a set of items.
export function Summary({ items }: { items: Item[] }) {
  const v = useItemValues()(items);
  return (
    <Paper
      variant="outlined"
      sx={{ p: 1.5, display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, rowGap: 1.5, textAlign: 'center' }}
    >
      <Stat label="Pakete" value={String(items.reduce((n, i) => n + i.count, 0))} />
      <Stat label="Gewicht" value={formatWeight(totalWeightG(items))} />
      <Stat label="Verkaufswert" value={formatEuro(v.saleCents)} hint={unpricedHint(v.saleUnpriced)} note="ohne private" />
      <Stat label="Gesamtwert" value={formatEuro(v.totalCents)} hint={unpricedHint(v.totalUnpriced)} note="mit privaten" />
    </Paper>
  );
}

export function Stat({ label, value, hint, note }: { label: string; value: string; hint?: string; note?: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 700 }}>{value}</Typography>
      {hint && (
        <Typography variant="caption" color="warning.main" component="div">
          {hint}
        </Typography>
      )}
      {note && (
        <Typography variant="caption" color="text.secondary" component="div">
          {note}
        </Typography>
      )}
    </Box>
  );
}
