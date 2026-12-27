'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useLookup } from '@/hooks/useLookup';
import { formatEuro, formatWeight, totalWeightG } from '@/lib/format';
import type { Item } from '@/lib/schema';

// Packages / weight / value of a set of items.
export function Summary({ items }: { items: Item[] }) {
  const lookup = useLookup();
  const values = items.map(lookup.value);
  const valueCents = values.reduce<number>((n, v) => n + (v ?? 0), 0);
  const unpriced = values.filter(v => v === null).length;
  return (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', textAlign: 'center' }}>
      <Stat label="Pakete" value={String(items.reduce((n, i) => n + i.count, 0))} />
      <Stat label="Gewicht" value={formatWeight(totalWeightG(items))} />
      <Stat label="Wert" value={formatEuro(valueCents)} hint={unpriced ? `${unpriced} ohne Preis` : undefined} />
    </Paper>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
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
    </Box>
  );
}
