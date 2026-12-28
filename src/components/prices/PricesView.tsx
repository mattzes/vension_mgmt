'use client';

import { useState } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Fab from '@mui/material/Fab';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import { ColorPicker } from '@/components/prices/ColorPicker';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { animalAvatarSx, type AnimalColor } from '@/lib/animalColors';
import { useLookup } from '@/hooks/useLookup';
import { centsToInput, formatEuro } from '@/lib/format';
import { createAnimal, deleteAnimal, deletePart, savePart, updateAnimal } from '@/lib/repo';
import { animalFormSchema, fieldErrors, partFormSchema, type Animal } from '@/lib/schema';

type PartEdit = { animal: Animal; partId: string | null };

export function PricesView() {
  const { animals, items } = useData();
  const [partEdit, setPartEdit] = useState<PartEdit | null>(null);
  const [animalEdit, setAnimalEdit] = useState<{ animal: Animal | null } | null>(null);

  const usage = (animalId: string, partId?: string) =>
    items.filter(i => i.animalId === animalId && (partId === undefined || i.partId === partId)).length;

  return (
    <Box sx={{ p: 2, pb: 10 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, flex: 1 }}>
          Preise
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => setAnimalEdit({ animal: null })}
          sx={{ display: { xs: 'none', md: 'inline-flex' } }}
        >
          Tierart
        </Button>
      </Box>

      {animals.length === 0 && (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
          Noch keine Preise. Lege eine Tierart an, z. B. Reh, mit ihren Fleischarten.
        </Typography>
      )}

      {/* masonry columns: cards of different heights stack without gaps */}
      <Box sx={{ columnCount: { xs: 1, md: 2, xl: 3 }, columnGap: 2 }}>
        {animals.map(a => (
          <AnimalCard
            key={a.id}
            animal={a}
            usage={usage}
            onEditPart={partId => setPartEdit({ animal: a, partId })}
            onRename={() => setAnimalEdit({ animal: a })}
          />
        ))}
      </Box>

      <Fab
        color="primary"
        aria-label="Tierart hinzufügen"
        onClick={() => setAnimalEdit({ animal: null })}
        sx={{ display: { md: 'none' }, position: 'fixed', right: 16, bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
      >
        <AddRounded />
      </Fab>

      {partEdit && (
        <PartSheet
          {...partEdit}
          used={partEdit.partId ? usage(partEdit.animal.id, partEdit.partId) : 0}
          onClose={() => setPartEdit(null)}
        />
      )}
      {animalEdit && <AnimalSheet animal={animalEdit.animal} onClose={() => setAnimalEdit(null)} />}
    </Box>
  );
}

function AnimalCard({
  animal,
  usage,
  onEditPart,
  onRename,
}: {
  animal: Animal;
  usage: (animalId: string, partId?: string) => number;
  onEditPart: (partId: string | null) => void;
  onRename: () => void;
}) {
  const { household } = useData();
  const { notify, run } = useFeedback();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  const parts = Object.entries(animal.parts).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'de'));
  const used = usage(animal.id);
  const badge = useLookup().badge({ animalId: animal.id });

  return (
    <Paper variant="outlined" sx={{ breakInside: 'avoid', mb: 2, display: 'inline-block', width: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', pl: 2, pr: 1, py: 1 }}>
        <Avatar sx={[{ width: 32, height: 32, fontSize: 13, fontWeight: 700, mr: 1.5 }, animalAvatarSx(badge.color)]}>
          {badge.initials}
        </Avatar>
        <Typography variant="h6" sx={{ flex: 1, fontWeight: 600 }}>
          {animal.name}
        </Typography>
        <IconButton aria-label={`${animal.name}: weitere Aktionen`} onClick={e => setMenu(e.currentTarget)}>
          <MoreVertRounded />
        </IconButton>
        <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
          <MenuItem
            onClick={() => {
              setMenu(null);
              onRename();
            }}
          >
            Bearbeiten
          </MenuItem>
          <MenuItem
            disabled={used > 0}
            onClick={() => {
              setMenu(null);
              setConfirm(true);
            }}
          >
            {used > 0 ? `Löschen (noch ${used} Einträge)` : 'Löschen'}
          </MenuItem>
        </Menu>
      </Box>
      <List dense disablePadding>
        {parts.map(([id, p]) => (
          <ListItemButton key={id} onClick={() => onEditPart(id)} sx={{ borderTop: 1, borderColor: 'divider' }}>
            <ListItemText
              primary={p.name}
              secondary={usage(animal.id, id) ? `${usage(animal.id, id)} im Bestand` : undefined}
            />
            <Typography sx={{ fontWeight: 600, color: p.priceCents === null ? 'warning.main' : 'text.primary' }}>
              {p.priceCents === null ? 'kein Preis' : formatEuro(p.priceCents)}
            </Typography>
          </ListItemButton>
        ))}
      </List>
      <Button startIcon={<AddRounded />} onClick={() => onEditPart(null)} sx={{ m: 1 }}>
        Fleischart
      </Button>
      <ConfirmDialog
        open={confirm}
        title={`${animal.name} löschen?`}
        message="Die Tierart und alle ihre Preise werden gelöscht."
        confirmLabel="Löschen"
        destructive
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          run(deleteAnimal(household!.id, animal.id));
          notify(`${animal.name} gelöscht`);
        }}
      />
    </Paper>
  );
}

function PartSheet({ animal, partId, used, onClose }: PartEdit & { used: number; onClose: () => void }) {
  const { household } = useData();
  const { notify, run } = useFeedback();
  const part = partId ? animal.parts[partId] : null;
  const [name, setName] = useState(part?.name ?? '');
  const [price, setPrice] = useState(centsToInput(part?.priceCents ?? null));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const parsed = partFormSchema.safeParse({ name, price });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    const duplicate = Object.entries(animal.parts).some(
      ([id, p]) => id !== partId && p.name.toLowerCase() === parsed.data.name.toLowerCase()
    );
    if (duplicate) return setErrors({ name: `${parsed.data.name} gibt es bei ${animal.name} schon.` });
    run(savePart(household!.id, animal.id, { name: parsed.data.name, priceCents: parsed.data.price }, partId ?? undefined));
    notify('Preis gespeichert', { severity: 'success' });
    onClose();
  };

  const remove = () => {
    run(deletePart(household!.id, animal.id, partId!));
    notify(`${part!.name} gelöscht`);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={part ? `${animal.name} · ${part.name}` : `Neue Fleischart für ${animal.name}`}
      actions={
        <>
          {part && (
            <Button color="error" onClick={remove} disabled={used > 0} sx={{ flex: 1 }}>
              {used > 0 ? `${used}× im Bestand` : 'Löschen'}
            </Button>
          )}
          <Button variant="contained" onClick={save} sx={{ flex: 1 }}>
            Speichern
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ pt: 1 }}>
        <TextField
          label="Fleischart"
          value={name}
          onChange={e => setName(e.target.value)}
          error={Boolean(errors.name)}
          helperText={errors.name}
          autoFocus={!part}
        />
        <TextField
          label="Preis"
          value={price}
          onChange={e => setPrice(e.target.value)}
          error={Boolean(errors.price)}
          helperText={
            errors.price ??
            'pro kg – oder pro Stück, wenn du Einträge „pro Stück“ abrechnest. Leer lassen = noch kein Preis.'
          }
          slotProps={{
            htmlInput: { inputMode: 'decimal' },
            input: { endAdornment: <Typography color="text.secondary">€</Typography> },
          }}
        />
      </Stack>
    </Sheet>
  );
}

function AnimalSheet({ animal, onClose }: { animal: Animal | null; onClose: () => void }) {
  const { household, animals } = useData();
  const { notify, run } = useFeedback();
  const [name, setName] = useState(animal?.name ?? '');
  const [color, setColor] = useState<AnimalColor | null>(animal?.color ?? null);
  const [partName, setPartName] = useState('');
  const [price, setPrice] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const parsedName = animalFormSchema.safeParse({ name });
    if (!parsedName.success) return setErrors(fieldErrors(parsedName.error));
    if (animals.some(a => a.id !== animal?.id && a.name.toLowerCase() === parsedName.data.name.toLowerCase()))
      return setErrors({ name: `${parsedName.data.name} gibt es schon.` });
    if (animal) {
      run(updateAnimal(household!.id, animal.id, parsedName.data.name, color));
    } else {
      let first;
      if (partName.trim() || price.trim()) {
        const parsedPart = partFormSchema.safeParse({ name: partName, price });
        if (!parsedPart.success) {
          const e = fieldErrors(parsedPart.error);
          return setErrors({ partName: e.name, price: e.price });
        }
        first = { name: parsedPart.data.name, priceCents: parsedPart.data.price };
      }
      run(createAnimal(household!.id, parsedName.data.name, color, first));
    }
    notify(animal ? 'Gespeichert' : `${parsedName.data.name} angelegt`, { severity: 'success' });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={animal ? 'Tierart bearbeiten' : 'Neue Tierart'}
      actions={
        <Button variant="contained" fullWidth onClick={save}>
          Speichern
        </Button>
      }
    >
      <Stack spacing={2.5} sx={{ pt: 1 }}>
        <TextField
          label="Tierart"
          placeholder="z. B. Reh"
          value={name}
          onChange={e => setName(e.target.value)}
          error={Boolean(errors.name)}
          helperText={errors.name}
          autoFocus
        />
        <ColorPicker value={color} onChange={setColor} />
        {!animal && (
          <>
            <Typography variant="body2" color="text.secondary">
              Erste Fleischart (optional, weitere kannst du danach hinzufügen)
            </Typography>
            <TextField
              label="Fleischart"
              placeholder="z. B. Keule"
              value={partName}
              onChange={e => setPartName(e.target.value)}
              error={Boolean(errors.partName)}
              helperText={errors.partName}
            />
            <TextField
              label="Preis"
              value={price}
              onChange={e => setPrice(e.target.value)}
              error={Boolean(errors.price)}
              helperText={errors.price}
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { endAdornment: <Typography color="text.secondary">€</Typography> },
              }}
            />
          </>
        )}
      </Stack>
    </Sheet>
  );
}
