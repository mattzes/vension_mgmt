'use client';

import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';
import { MAX_RESERVATIONS, type Reservation } from '@/lib/schema';

type Props = {
  value: Reservation[];
  onChange: (v: Reservation[]) => void;
  total: number; // packages in the entry
  unitLabel: string; // "Pakete" / "Stück"
  suggestions: string[];
  error?: string;
};

// Edit "who gets how many" of one entry. Names come with suggestions from earlier reservations.
export function ReservationsEditor({ value, onChange, total, unitLabel, suggestions, error }: Props) {
  const reserved = value.reduce((n, r) => n + r.count, 0);
  const free = total - reserved;
  const update = (i: number, patch: Partial<Reservation>) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'baseline', mb: 1 }}>
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500, flex: 1 }}>
          Reserviert
        </Typography>
        <Typography variant="body2" color={free < 0 ? 'error' : 'text.secondary'}>
          {free >= 0 ? `${free} von ${total} frei` : `${-free} zu viel reserviert`}
        </Typography>
      </Box>

      {value.map((r, i) => (
        <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Autocomplete
            freeSolo
            options={suggestions}
            inputValue={r.name}
            onInputChange={(_, v) => update(i, { name: v })}
            sx={{ flex: 1, minWidth: 0 }}
            renderInput={params => <TextField {...params} size="small" placeholder="Für wen?" aria-label={`Reservierung ${i + 1}: Name`} />}
          />
          <Box sx={{ display: 'inline-flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 3, flexShrink: 0 }}>
            <IconButton size="small" aria-label="weniger" onClick={() => update(i, { count: Math.max(1, r.count - 1) })} disabled={r.count <= 1} sx={{ width: 40, height: 40 }}>
              <RemoveRounded fontSize="small" />
            </IconButton>
            <Typography sx={{ minWidth: 28, textAlign: 'center', fontWeight: 600 }} aria-live="polite">
              {r.count}
            </Typography>
            <IconButton size="small" aria-label="mehr" onClick={() => update(i, { count: r.count + 1 })} disabled={free <= 0} sx={{ width: 40, height: 40 }}>
              <AddRounded fontSize="small" />
            </IconButton>
          </Box>
          <IconButton aria-label={`Reservierung ${r.name || i + 1} entfernen`} onClick={() => onChange(value.filter((_, j) => j !== i))} sx={{ flexShrink: 0 }}>
            <CloseRounded />
          </IconButton>
        </Box>
      ))}

      {error && (
        <Typography variant="body2" color="error" sx={{ mb: 1 }}>
          {error}
        </Typography>
      )}

      <Button
        startIcon={<AddRounded />}
        onClick={() => onChange([...value, { name: '', count: 1 }])}
        disabled={free <= 0 || value.length >= MAX_RESERVATIONS}>
        {free <= 0 && value.length ? `Alle ${unitLabel} reserviert` : 'Reservieren'}
      </Button>
    </Box>
  );
}
