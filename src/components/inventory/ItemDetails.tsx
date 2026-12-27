'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import BookmarkAddRounded from '@mui/icons-material/BookmarkAddRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import LockOpenRounded from '@mui/icons-material/LockOpenRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import OutputRounded from '@mui/icons-material/OutputRounded';
import SwapHorizRounded from '@mui/icons-material/SwapHorizRounded';
import { ChipSelect } from '@/components/ChipSelect';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { useLookup } from '@/hooks/useLookup';
import Autocomplete from '@mui/material/Autocomplete';
import { NumberStepper } from '@/components/Stepper';
import { formatEuro, formatMonth, formatQuantity, formatWeight, freeCount } from '@/lib/format';
import { cancelReservation, deleteItem, handOut, moveItem, reserve, restoreItem, setPrivate, takeOne } from '@/lib/repo';
import { MAX_RESERVATIONS, type Item } from '@/lib/schema';
import { useReservationNames } from './ItemForm';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 1, borderBottom: 1, borderColor: 'divider' }}>
      <Typography color="text.secondary">{label}</Typography>
      <Typography sx={{ fontWeight: 500, textAlign: 'right' }}>{value}</Typography>
    </Box>
  );
}

type Props = { item: Item; onEdit: () => void; onDone: () => void };

// Content of the bottom sheet (phones) or the right-hand pane (tablets).
export function ItemDetails({ item, onEdit, onDone }: Props) {
  const { household } = useData();
  const lookup = useLookup();
  const { notify, run } = useFeedback();
  const [moving, setMoving] = useState(false);
  const [reserving, setReserving] = useState(false);
  const free = freeCount(item);
  const unitLabel = item.unit === 'count' ? 'Stück' : 'Pakete';
  const hid = household!.id;
  const value = lookup.value(item);
  const price = lookup.priceCents(item);
  const title = `${lookup.animalName(item)} · ${lookup.partName(item)}`;

  const takeOut = () => {
    const before = item;
    run(takeOne(hid, item), 'Konnte nicht entnommen werden.');
    notify(item.count <= 1 ? `${title}: letztes Paket entnommen` : `${title}: 1 entnommen, noch ${item.count - 1}`, {
      undo: () => run(restoreItem(hid, before)),
    });
    if (item.count <= 1) onDone();
  };

  const giveOut = (name: string) => {
    const before = item;
    run(handOut(hid, item, name), 'Konnte nicht entnommen werden.');
    notify(`${title}: 1 für ${name} entnommen`, { undo: () => run(restoreItem(hid, before)) });
    if (item.count <= 1) onDone();
  };

  const cancel = (name: string) => {
    const before = item;
    run(cancelReservation(hid, item, name), 'Konnte nicht aufgehoben werden.');
    notify(`Reservierung für ${name} aufgehoben`, { undo: () => run(restoreItem(hid, before)) });
  };

  const togglePrivate = () => {
    const next = !item.private;
    run(setPrivate(hid, item, next), 'Konnte nicht geändert werden.');
    notify(next ? `${title} ist jetzt privat` : `${title} steht wieder zum Verkauf`, {
      undo: () => run(setPrivate(hid, item, !next)),
    });
  };

  const remove = () => {
    const before = item;
    run(deleteItem(hid, item.id), 'Konnte nicht gelöscht werden.');
    notify(`${title} gelöscht`, { undo: () => run(restoreItem(hid, before)) });
    onDone();
  };

  return (
    <Box>
      <Typography variant="h6" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1, mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip size="small" label={formatQuantity(item)} />
        {item.private && <Chip size="small" icon={<LockRounded />} label="Privat" />}
        {item.reservations.length > 0 && (
          <Chip size="small" color={free ? 'default' : 'secondary'} variant="outlined" label={free ? `${free} frei` : 'alles reserviert'} />
        )}
      </Stack>

      {item.reservations.length > 0 && (
        <Box sx={{ mb: 2, border: 1, borderColor: 'divider', borderRadius: '20px', overflow: 'hidden' }}>
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5, pb: 0.5, fontWeight: 500 }}>
            Reserviert
          </Typography>
          {item.reservations.map(r => (
            <Box key={r.name} sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 0.5, py: 0.5 }}>
              <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 600 }} noWrap>
                {r.name}
              </Typography>
              <Typography color="text.secondary" sx={{ flexShrink: 0 }}>
                {r.count} {r.count === 1 && item.unit === 'weight' ? 'Paket' : unitLabel}
              </Typography>
              <Button
                size="small"
                startIcon={<OutputRounded />}
                onClick={() => giveOut(r.name)}
                aria-label={`1 für ${r.name} entnehmen`}
                sx={{ flexShrink: 0 }}>
                1 entnehmen
              </Button>
              <IconButton aria-label={`Reservierung für ${r.name} aufheben`} onClick={() => cancel(r.name)} sx={{ flexShrink: 0 }}>
                <CloseRounded />
              </IconButton>
            </Box>
          ))}
        </Box>
      )}

      <Row label="Truhe" value={lookup.freezerName(item.freezerId)} />
      {lookup.hasDrawers(item.freezerId) && <Row label="Schublade" value={item.drawer ?? 'Ohne'} />}
      <Row label="Eingefroren" value={formatMonth(item.frozenAt.toDate())} />
      {item.unit === 'weight' && item.weightPerPackageG !== null && item.count > 1 && (
        <Row label="Gesamtgewicht" value={formatWeight(item.weightPerPackageG * item.count)} />
      )}
      <Row
        label={item.unit === 'count' ? 'Preis pro Stück' : 'Preis pro kg'}
        value={price === null ? 'kein Preis' : formatEuro(price)}
      />
      <Row label="Wert" value={item.private ? 'privat, nicht zum Verkauf' : value === null ? '–' : formatEuro(value)} />

      <Stack spacing={1} sx={{ mt: 3 }}>
        <Button variant="contained" size="large" startIcon={<OutputRounded />} onClick={takeOut} disabled={free < 1}>
          {free < 1 ? 'Alles reserviert' : item.reservations.length ? '1 freies entnehmen' : '1 entnehmen'}
        </Button>
        {!item.private && (
          <Button
            variant="outlined"
            startIcon={<BookmarkAddRounded />}
            onClick={() => setReserving(true)}
            disabled={free < 1 || item.reservations.length >= MAX_RESERVATIONS}>
            Reservieren
          </Button>
        )}
        <Button
          variant="outlined"
          startIcon={item.private ? <LockOpenRounded /> : <LockRounded />}
          onClick={togglePrivate}
          disabled={!item.private && item.reservations.length > 0}>
          {item.private ? 'Zum Verkauf freigeben' : 'Als privat markieren'}
        </Button>
        {!item.private && item.reservations.length > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
            Privat geht erst, wenn nichts mehr reserviert ist.
          </Typography>
        )}
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" sx={{ flex: 1 }} startIcon={<SwapHorizRounded />} onClick={() => setMoving(true)}>
            Verschieben
          </Button>
          <Button variant="outlined" sx={{ flex: 1 }} startIcon={<EditRounded />} onClick={onEdit}>
            Bearbeiten
          </Button>
        </Stack>
        <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={remove}>
          Löschen
        </Button>
      </Stack>

      {moving && <MoveSheet item={item} onClose={() => setMoving(false)} />}
      {reserving && <ReserveSheet item={item} free={free} unitLabel={unitLabel} onClose={() => setReserving(false)} />}
    </Box>
  );
}

function MoveSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { household, freezers } = useData();
  const { notify, run } = useFeedback();
  const [freezerId, setFreezerId] = useState(item.freezerId);
  const [drawer, setDrawer] = useState<number | null>(item.drawer);
  const freezer = freezers.find(f => f.id === freezerId);

  const save = () => {
    run(moveItem(household!.id, item.id, freezerId, drawer), 'Konnte nicht verschoben werden.');
    notify('Verschoben', { severity: 'success' });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Verschieben"
      actions={
        <Button variant="contained" fullWidth onClick={save}>
          Hierhin verschieben
        </Button>
      }>
      <Stack spacing={3} sx={{ pt: 1 }}>
        <ChipSelect
          label="Truhe"
          value={freezerId}
          onChange={v => {
            setFreezerId(v);
            setDrawer(null);
          }}
          options={freezers.map(f => ({ value: f.id, label: f.name }))}
        />
        {freezer && freezer.drawerCount > 0 && (
          <ChipSelect<number | null>
            label="Schublade"
            value={drawer}
            onChange={setDrawer}
            options={[{ value: null, label: 'Ohne' }, ...Array.from({ length: freezer.drawerCount }, (_, i) => ({ value: i + 1, label: String(i + 1) }))]}
          />
        )}
      </Stack>
    </Sheet>
  );
}

function ReserveSheet({ item, free, unitLabel, onClose }: { item: Item; free: number; unitLabel: string; onClose: () => void }) {
  const { household, items } = useData();
  const { notify, run } = useFeedback();
  const names = useReservationNames(items);
  const [name, setName] = useState('');
  const [count, setCount] = useState(1);
  const [error, setError] = useState<string>();

  const save = () => {
    const n = name.trim();
    if (!n) return setError('Bitte gib einen Namen an.');
    if (n.length > 60) return setError('Bitte höchstens 60 Zeichen.');
    run(reserve(household!.id, item, n, count), 'Konnte nicht reserviert werden.');
    notify(`${count} für ${n} reserviert`, { severity: 'success' });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Reservieren"
      actions={
        <Button variant="contained" fullWidth onClick={save}>
          Reservieren
        </Button>
      }>
      <Stack spacing={3} sx={{ pt: 1 }}>
        <Autocomplete
          freeSolo
          options={names}
          inputValue={name}
          onInputChange={(_, v) => {
            setName(v);
            setError(undefined);
          }}
          renderInput={params => <TextField {...params} label="Für wen?" autoFocus error={Boolean(error)} helperText={error} />}
        />
        <NumberStepper label={`${unitLabel} (${free} frei)`} value={count} onChange={setCount} min={1} max={free} />
      </Stack>
    </Sheet>
  );
}
