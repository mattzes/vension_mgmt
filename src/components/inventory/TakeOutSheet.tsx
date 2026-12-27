'use client';

import { useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useAuth } from '@/components/AuthProvider';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { NumberStepper } from '@/components/Stepper';
import { useLookup } from '@/hooks/useLookup';
import { centsToInput, formatEuro, freeCount, itemValueCents } from '@/lib/format';
import { parseEuroToCents } from '@/lib/price';
import { takeOut, undoTakeOut } from '@/lib/repo';
import type { Item, RemovalKind } from '@/lib/schema';
import { useReservationNames } from './ItemForm';

type Props = {
  item: Item;
  // set: take out of this person's reservation (always a sale to them)
  buyer: string | null;
  onClose: () => void;
  // called when the last package was taken, so the details view can close
  onUsedUp: () => void;
};

// Asks how many packages, whether they were sold or used privately, and for a sale the total received
// (pre-filled with the stored value). Records the take-out in households/{hid}/removals.
export function TakeOutSheet({ item, buyer, onClose, onUsedUp }: Props) {
  const { household, items } = useData();
  const { user } = useAuth();
  const lookup = useLookup();
  const { notify, run } = useFeedback();
  const names = useReservationNames(items);

  const reservation = buyer === null ? null : (item.reservations.find(r => r.name === buyer) ?? null);
  const max = buyer === null ? freeCount(item) : (reservation?.count ?? 0);
  const [count, setCount] = useState(Math.max(1, buyer === null ? 1 : max));
  const fixedKind: RemovalKind | null = item.private ? 'private' : buyer !== null ? 'sold' : null;
  const [kind, setKind] = useState<RemovalKind>(fixedKind ?? 'sold');
  // null = follow the stored value for the chosen count; a string once the user typed an amount
  const [priceText, setPriceText] = useState<string | null>(null);
  const [buyerText, setBuyerText] = useState('');
  const [error, setError] = useState<string>();

  const title = `${lookup.animalName(item)} · ${lookup.partName(item)}`;
  const unitLabel = item.unit === 'count' ? 'Stück' : 'Pakete';
  const valueCents = itemValueCents({ ...item, count }, lookup.priceCents(item));
  const shownPrice = priceText ?? (valueCents === null ? '' : centsToInput(valueCents));

  const save = () => {
    let priceCents: number | null = null;
    if (kind === 'sold') {
      priceCents = parseEuroToCents(shownPrice);
      if (priceCents === null) return setError('Bitte gib den erhaltenen Betrag an.');
      if (!Number.isFinite(priceCents)) return setError('Bitte gib einen Betrag wie 12,50 an.');
    }
    const to = buyer ?? (kind === 'sold' ? buyerText.trim() || null : null);
    if (to && to.length > 60) return setError('Der Name darf höchstens 60 Zeichen haben.');
    if (!household || !user) return;
    const before = item;
    const { id, done } = takeOut(household.id, user.uid, item, {
      kind,
      count,
      priceCents,
      buyer: to,
      fromReservation: buyer,
      valueCents,
      animalName: lookup.animalName(item),
      partName: lookup.partName(item),
    });
    run(done, 'Konnte nicht entnommen werden.');
    const what = `${count} × ${title}`;
    notify(kind === 'sold' ? `${what} verkauft für ${formatEuro(priceCents ?? 0)}` : `${what} privat entnommen`, {
      undo: () => run(undoTakeOut(household.id, before, id)),
    });
    onClose();
    if (count >= item.count) onUsedUp();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Entnehmen"
      actions={
        <>
          <Button sx={{ flex: 1 }} onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="contained" sx={{ flex: 1 }} onClick={save} disabled={max < 1}>
            Entnehmen
          </Button>
        </>
      }
    >
      <Stack spacing={3} sx={{ pt: 1 }}>
        <Typography sx={{ fontWeight: 600 }}>
          {title}
          {buyer !== null && (
            <Typography component="span" color="text.secondary" sx={{ fontWeight: 400 }}>
              {' '}
              · für {buyer}
            </Typography>
          )}
        </Typography>

        <NumberStepper
          label={buyer === null ? `${unitLabel} (${max} frei)` : `${unitLabel} (${max} reserviert)`}
          labelPosition="start"
          value={count}
          onChange={n => {
            setCount(n);
            setError(undefined);
          }}
          min={1}
          max={Math.max(1, max)}
        />

        {fixedKind === null ? (
          <ToggleButtonGroup
            exclusive
            fullWidth
            value={kind}
            onChange={(_, v: RemovalKind | null) => v && setKind(v)}
            size="small"
          >
            <ToggleButton value="sold">Verkauft</ToggleButton>
            <ToggleButton value="private">Privat verbraucht</ToggleButton>
          </ToggleButtonGroup>
        ) : (
          item.private && (
            <Typography variant="body2" color="text.secondary">
              Privater Eintrag: wird als privat verbraucht erfasst.
            </Typography>
          )
        )}

        {kind === 'sold' && (
          <>
            <TextField
              label={`Erhalten (gesamt für ${count})`}
              value={shownPrice}
              onChange={e => {
                setPriceText(e.target.value);
                setError(undefined);
              }}
              error={Boolean(error)}
              helperText={
                error ??
                (valueCents === null
                  ? 'Für diese Fleischart ist kein Preis hinterlegt.'
                  : `Hinterlegter Wert: ${formatEuro(valueCents)}`)
              }
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { endAdornment: <InputAdornment position="end">€</InputAdornment> },
              }}
            />
            {buyer === null && (
              <Autocomplete
                freeSolo
                options={names}
                inputValue={buyerText}
                onInputChange={(_, v) => setBuyerText(v)}
                renderInput={params => <TextField {...params} label="An wen? (optional)" />}
              />
            )}
          </>
        )}
      </Stack>
    </Sheet>
  );
}
