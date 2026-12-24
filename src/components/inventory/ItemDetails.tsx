'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import OutputRounded from '@mui/icons-material/OutputRounded';
import SwapHorizRounded from '@mui/icons-material/SwapHorizRounded';
import { ChipSelect } from '@/components/ChipSelect';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { useLookup } from '@/hooks/useLookup';
import { formatEuro, formatMonth, formatQuantity, formatWeight } from '@/lib/format';
import { deleteItem, moveItem, restoreItem, takeOne } from '@/lib/repo';
import type { Item } from '@/lib/schema';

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
        {item.reservedFor && <Chip size="small" color="secondary" variant="outlined" label={`für ${item.reservedFor}`} />}
      </Stack>

      <Row label="Truhe" value={lookup.freezerName(item.freezerId)} />
      <Row label="Schublade" value={item.drawer ?? 'Ohne'} />
      <Row label="Eingefroren" value={formatMonth(item.frozenAt.toDate())} />
      {item.unit === 'weight' && item.weightPerPackageG !== null && item.count > 1 && (
        <Row label="Gesamtgewicht" value={formatWeight(item.weightPerPackageG * item.count)} />
      )}
      <Row
        label={item.unit === 'count' ? 'Preis pro Stück' : 'Preis pro kg'}
        value={price === null ? 'kein Preis' : formatEuro(price)}
      />
      <Row label="Wert" value={value === null ? '–' : formatEuro(value)} />

      <Stack spacing={1} sx={{ mt: 3 }}>
        <Button variant="contained" size="large" startIcon={<OutputRounded />} onClick={takeOut}>
          1 entnehmen
        </Button>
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
        {freezer && (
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
