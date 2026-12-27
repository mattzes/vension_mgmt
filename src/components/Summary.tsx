'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useLookup } from '@/hooks/useLookup';
import { formatEuro, formatWeight, totalWeightG } from '@/lib/format';
import type { Item } from '@/lib/schema';

// Packages / weight of a set of items, and the value of what is for sale (private entries excluded).
export function Summary({ items }: { items: Item[] }) {
  const lookup = useLookup();
  const forSale = items.filter(i => !i.private);
  const values = forSale.map(lookup.value);
  const valueCents = values.reduce<number>((n, v) => n + (v ?? 0), 0);
  const unpriced = values.filter(v => v === null).length;
  const privateCount = items.length - forSale.length;
  return (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', textAlign: 'center' }}>
      <Stat label="Pakete" value={String(items.reduce((n, i) => n + i.count, 0))} />
      <Stat label="Gewicht" value={formatWeight(totalWeightG(items))} />
      <Stat
        label="Wert"
        value={formatEuro(valueCents)}
        hint={unpriced ? `${unpriced} ohne Preis` : undefined}
        note={privateCount ? `ohne ${privateCount} private` : undefined}
      />
    </Paper>
  );
}

function Stat({ label, value, hint, note }: { label: string; value: string; hint?: string; note?: string }) {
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
