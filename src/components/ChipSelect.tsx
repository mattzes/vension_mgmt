'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import FormHelperText from '@mui/material/FormHelperText';
import Typography from '@mui/material/Typography';

type Option<T> = { value: T; label: React.ReactNode };

type Props<T> = {
  label: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string;
  // one scrollable row instead of wrapping (for long lists on phones)
  scroll?: boolean;
  empty?: React.ReactNode;
};

// Big, thumb-friendly single choice. Replaces dropdowns in forms.
export function ChipSelect<T extends string | number | null>({ label, options, value, onChange, error, scroll, empty }: Props<T>) {
  return (
    <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Typography component="legend" variant="body2" color={error ? 'error' : 'text.secondary'} sx={{ mb: 1, fontWeight: 500 }}>
        {label}
      </Typography>
      {options.length === 0 && empty}
      <Box
        role="radiogroup"
        aria-label={label}
        sx={{
          display: 'flex',
          gap: 1,
          flexWrap: scroll ? 'nowrap' : 'wrap',
          overflowX: scroll ? 'auto' : 'visible',
          pb: scroll ? 0.5 : 0,
          mx: scroll ? -2.5 : 0,
          px: scroll ? 2.5 : 0,
          scrollbarWidth: 'none',
        }}>
        {options.map(o => {
          const selected = o.value === value;
          return (
            <Chip
              key={String(o.value)}
              label={o.label}
              role="radio"
              aria-checked={selected}
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'filled' : 'outlined'}
              onClick={() => onChange(o.value)}
              sx={{ flexShrink: 0 }}
            />
          );
        })}
      </Box>
      {error && <FormHelperText error>{error}</FormHelperText>}
    </Box>
  );
}
