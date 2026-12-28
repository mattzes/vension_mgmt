'use client';

import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import BlockRounded from '@mui/icons-material/BlockRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { ANIMAL_COLORS, type AnimalColor } from '@/lib/animalColors';

const SIZE = 36;

// Row of colour swatches for an animal; "keine" = default text colour.
export function ColorPicker({ value, onChange }: { value: AnimalColor | null; onChange: (c: AnimalColor | null) => void }) {
  const swatch = (selected: boolean) => ({
    width: SIZE,
    height: SIZE,
    borderRadius: '50%',
    outline: selected ? 2 : 0,
    outlineColor: 'text.primary',
    outlineOffset: 2,
  });
  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Farbe in der Übersicht
      </Typography>
      <Box role="radiogroup" aria-label="Farbe" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
        <ButtonBase
          role="radio"
          aria-checked={value === null}
          aria-label="Keine Farbe"
          onClick={() => onChange(null)}
          sx={[swatch(value === null), { border: 1, borderColor: 'divider', color: 'text.secondary' }]}
        >
          <BlockRounded fontSize="small" />
        </ButtonBase>
        {(Object.keys(ANIMAL_COLORS) as AnimalColor[]).map(c => (
          <ButtonBase
            key={c}
            role="radio"
            aria-checked={value === c}
            aria-label={ANIMAL_COLORS[c].label}
            onClick={() => onChange(c)}
            sx={theme => ({
              ...swatch(value === c),
              bgcolor: ANIMAL_COLORS[c].light,
              color: '#fff',
              ...theme.applyStyles('dark', { bgcolor: ANIMAL_COLORS[c].dark, color: '#000' }),
            })}
          >
            {value === c && <CheckRounded fontSize="small" />}
          </ButtonBase>
        ))}
      </Box>
    </Box>
  );
}
