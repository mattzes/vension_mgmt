'use client';

import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';

export function NumberStepper({ label, value, onChange, min = 1, max = 999 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1, fontWeight: 500 }}>
        {label}
      </Typography>
      <Box sx={{ display: 'inline-flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 3 }}>
        <IconButton aria-label={`${label} verringern`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} sx={{ width: 48, height: 48 }}>
          <RemoveRounded />
        </IconButton>
        <Typography aria-live="polite" sx={{ minWidth: 40, textAlign: 'center', fontWeight: 600, fontSize: 18 }}>
          {value}
        </Typography>
        <IconButton aria-label={`${label} erhöhen`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} sx={{ width: 48, height: 48 }}>
          <AddRounded />
        </IconButton>
      </Box>
    </Box>
  );
}
