'use client';

import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import NextLink from 'next/link';
import { ChipSelect } from '@/components/ChipSelect';
import { useAuth } from '@/components/AuthProvider';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { NumberStepper } from '@/components/Stepper';
import { createItem, updateItem } from '@/lib/repo';
import { fieldErrors, itemFormSchema, type Item, type Reservation, type Unit } from '@/lib/schema';
import { ReservationsEditor } from './ReservationsEditor';
import { toMonthInput } from '@/lib/format';

type Draft = {
  freezerId: string;
  drawer: number | null;
  animalId: string;
  partId: string;
  unit: Unit;
  weight: string;
  count: number;
  month: string;
  reservations: Reservation[];
  private: boolean;
};


const fromItem = (i: Item): Draft => ({
  freezerId: i.freezerId,
  drawer: i.drawer,
  animalId: i.animalId,
  partId: i.partId,
  unit: i.unit,
  weight: i.weightPerPackageG === null ? '' : String(i.weightPerPackageG),
  count: i.count,
  month: toMonthInput(i.frozenAt.toDate()),
  reservations: i.reservations,
  private: i.private,
});

type Props = {
  open: boolean;
  onClose: () => void;
  item?: Item | null;
  defaultFreezerId?: string;
};

export function ItemForm(props: Props) {
  // remount per opening so the draft starts fresh
  if (!props.open) return null;
  return <ItemFormInner {...props} key={props.item?.id ?? 'new'} />;
}

function ItemFormInner({ open, onClose, item, defaultFreezerId }: Props) {
  const { household, freezers, animals, items } = useData();
  const { user } = useAuth();
  const { notify, run } = useFeedback();
  const [draft, setDraft] = useState<Draft>(() =>
    item
      ? fromItem(item)
      : {
          freezerId: defaultFreezerId ?? freezers[0]?.id ?? '',
          drawer: null,
          animalId: animals.length === 1 ? animals[0].id : '',
          partId: '',
          unit: 'weight',
          weight: '',
          count: 1,
          month: toMonthInput(new Date()),
          reservations: [],
          private: false,
        }
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft(d => ({ ...d, [key]: value }));
    setErrors(e => ({ ...e, [key]: '' }));
  };

  const freezer = freezers.find(f => f.id === draft.freezerId);
  // names reserved for before in this household, most used first
  const reservationNames = useReservationNames(items);
  const animal = animals.find(a => a.id === draft.animalId);
  const parts = animal ? Object.entries(animal.parts).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'de')) : [];

  const save = (another: boolean) => {
    const parsed = itemFormSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (freezer && parsed.data.drawer !== null && parsed.data.drawer > freezer.drawerCount) {
      setErrors({ drawer: 'Diese Schublade gibt es in der Truhe nicht.' });
      return;
    }
    if (!household || !user) return;
    // Don't await: with the offline cache the change shows immediately and syncs later.
    if (item) run(updateItem(household.id, item.id, parsed.data), 'Der Eintrag konnte nicht gespeichert werden.');
    else run(createItem(household.id, user.uid, parsed.data), 'Der Eintrag konnte nicht angelegt werden.');
    notify(item ? 'Eintrag gespeichert' : 'Eintrag angelegt', { severity: 'success' });
    if (another) {
      // keep where/what/when, reset the package details
      setDraft(d => ({ ...d, partId: '', weight: '', count: 1, reservations: [] }));
      setErrors({});
    } else onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}
      actions={
        <>
          {!item && (
            <Button variant="outlined" sx={{ flex: 1 }} onClick={() => save(true)}>
              Speichern &amp; weiteres
            </Button>
          )}
          <Button variant="contained" sx={{ flex: 1 }} onClick={() => save(false)}>
            Speichern
          </Button>
        </>
      }>
      <Stack spacing={3} sx={{ pt: 1 }}>
        {freezers.length > 1 && (
          <ChipSelect
            label="Truhe"
            value={draft.freezerId}
            onChange={v => {
              set('freezerId', v);
              set('drawer', null);
            }}
            options={freezers.map(f => ({ value: f.id, label: f.name }))}
            error={errors.freezerId}
          />
        )}

        {freezer && freezer.drawerCount > 0 && (
          <ChipSelect<number | null>
            label="Schublade"
            value={draft.drawer}
            onChange={v => set('drawer', v)}
            options={[{ value: null, label: 'Ohne' }, ...Array.from({ length: freezer.drawerCount }, (_, i) => ({ value: i + 1, label: String(i + 1) }))]}
            error={errors.drawer}
          />
        )}

        <ChipSelect
          label="Tierart"
          value={draft.animalId}
          onChange={v => {
            set('animalId', v);
            set('partId', '');
          }}
          options={animals.map(a => ({ value: a.id, label: a.name }))}
          error={errors.animalId}
          empty={
            <Typography variant="body2">
              Noch keine Preise angelegt.{' '}
              <NextLink href="/prices" onClick={onClose}>
                Zu den Preisen
              </NextLink>
            </Typography>
          }
        />

        {animal && (
          <ChipSelect
            label="Fleischart"
            value={draft.partId}
            onChange={v => set('partId', v)}
            options={parts.map(([id, p]) => ({ value: id, label: p.name }))}
            error={errors.partId}
            empty={<Typography variant="body2">Für {animal.name} sind noch keine Fleischarten angelegt.</Typography>}
          />
        )}

        <div>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1, fontWeight: 500 }}>
            Abrechnung
          </Typography>
          <ToggleButtonGroup exclusive fullWidth value={draft.unit} onChange={(_, v: Unit | null) => v && set('unit', v)} size="small">
            <ToggleButton value="weight">nach Gewicht (€/kg)</ToggleButton>
            <ToggleButton value="count">pro Stück</ToggleButton>
          </ToggleButtonGroup>
        </div>

        <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
          <NumberStepper
            label={draft.unit === 'count' ? 'Stück' : 'Pakete'}
            labelPosition="start"
            value={draft.count}
            onChange={v => set('count', v)}
          />
          <TextField
            label={draft.unit === 'count' ? 'Gewicht je Stück (optional)' : 'Gewicht je Paket'}
            value={draft.weight}
            onChange={e => set('weight', e.target.value)}
            error={Boolean(errors.weight)}
            helperText={errors.weight}
            slotProps={{
              htmlInput: { inputMode: 'numeric', pattern: '[0-9]*' },
              input: { endAdornment: <Typography color="text.secondary">g</Typography> },
            }}
            sx={{ flex: 1, minWidth: 0 }}
          />
        </Stack>

        <TextField
          label="Eingefroren im"
          type="month"
          value={draft.month}
          onChange={e => set('month', e.target.value)}
          error={Boolean(errors.month)}
          helperText={errors.month}
          slotProps={{ inputLabel: { shrink: true } }}
        />

        <Box>
          <FormControlLabel
            control={<Switch checked={draft.private} onChange={e => set('private', e.target.checked)} />}
            label="Privat – nicht zum Verkauf"
          />
          {errors.private && (
            <Typography color="error" variant="body2">
              {errors.private}
            </Typography>
          )}
        </Box>

        {/* private entries can't be reserved; existing reservations stay visible so they can be removed */}
        {(!draft.private || draft.reservations.length > 0) && (
          <ReservationsEditor
            value={draft.reservations}
            onChange={v => set('reservations', v)}
            total={draft.count}
            unitLabel={draft.unit === 'count' ? 'Stück' : 'Pakete'}
            suggestions={reservationNames}
            error={errors.reservations}
          />
        )}
      </Stack>
    </Sheet>
  );
}

export function useReservationNames(items: Item[]) {
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) for (const r of i.reservations) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).map(([n]) => n);
  }, [items]);
}
