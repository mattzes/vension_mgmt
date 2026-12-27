'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Fab from '@mui/material/Fab';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import KitchenRounded from '@mui/icons-material/KitchenRounded';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { Summary, useItemValues } from '@/components/Summary';
import { NumberStepper } from '@/components/Stepper';
import { formatEuro, formatWeight, totalWeightG } from '@/lib/format';
import { createFreezer, deleteFreezer, updateFreezer } from '@/lib/repo';
import { freezerFormSchema, MAX_DRAWERS, type Freezer } from '@/lib/schema';

export function FreezersView() {
  const { freezers, items } = useData();
  const values = useItemValues();
  const [edit, setEdit] = useState<{ freezer: Freezer | null } | null>(null);

  return (
    <Box sx={{ p: 2, pb: 10 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, flex: 1 }}>
          Truhen
        </Typography>
        <Button variant="contained" startIcon={<AddRounded />} onClick={() => setEdit({ freezer: null })} sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
          Truhe
        </Button>
      </Box>

      {freezers.length > 0 && (
        <Box sx={{ mb: 2 }}>
          <Summary items={items} />
        </Box>
      )}

      {freezers.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 6 }}>
          <Typography color="text.secondary">Noch keine Truhe angelegt.</Typography>
          <Button variant="contained" sx={{ mt: 2 }} startIcon={<AddRounded />} onClick={() => setEdit({ freezer: null })}>
            Truhe anlegen
          </Button>
        </Box>
      )}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1fr 1fr 1fr' } }}>
        {freezers.map(f => {
          const inside = items.filter(i => i.freezerId === f.id);
          const v = values(inside);
          return (
            <Paper key={f.id} variant="outlined" sx={{ p: 2, cursor: 'pointer' }} onClick={() => setEdit({ freezer: f })} role="button" tabIndex={0}
              onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setEdit({ freezer: f })}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <KitchenRounded color="primary" />
                <Typography variant="h6" sx={{ fontWeight: 600, flex: 1 }} noWrap>
                  {f.name}
                </Typography>
              </Box>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {drawerText(f.drawerCount)} · {inside.reduce((n, i) => n + i.count, 0)} Pakete · {formatWeight(totalWeightG(inside))}
              </Typography>
              <Box sx={{ display: 'flex', gap: 3, mt: 1 }}>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Verkaufswert
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>{formatEuro(v.saleCents)}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Gesamtwert (mit privaten)
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>{formatEuro(v.totalCents)}</Typography>
                </Box>
              </Box>
            </Paper>
          );
        })}
      </Box>

      <Fab
        color="primary"
        aria-label="Truhe hinzufügen"
        onClick={() => setEdit({ freezer: null })}
        sx={{ display: { md: 'none' }, position: 'fixed', right: 16, bottom: 'calc(80px + env(safe-area-inset-bottom))' }}>
        <AddRounded />
      </Fab>

      {edit && <FreezerSheet freezer={edit.freezer} onClose={() => setEdit(null)} />}
    </Box>
  );
}

function FreezerSheet({ freezer, onClose }: { freezer: Freezer | null; onClose: () => void }) {
  const { household, freezers, items } = useData();
  const { notify, run } = useFeedback();
  const [name, setName] = useState(freezer?.name ?? (freezers.length ? `Truhe ${freezers.length + 1}` : 'Gefriertruhe'));
  const [drawers, setDrawers] = useState(freezer?.drawerCount ?? 5);
  const [error, setError] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const inside = freezer ? items.filter(i => i.freezerId === freezer.id) : [];
  const highestUsed = Math.max(0, ...inside.map(i => i.drawer ?? 0));
  // Switching to "no drawers" puts everything into the one compartment; switching from "no drawers"
  // to drawers puts everything into drawer 1. Any other reduction must be cleared by hand first.
  const move =
    freezer && drawers === 0 && freezer.drawerCount > 0
      ? { itemIds: inside.filter(i => i.drawer !== null).map(i => i.id), to: null }
      : freezer && drawers > 0 && freezer.drawerCount === 0
        ? { itemIds: inside.map(i => i.id), to: 1 }
        : null;

  const save = () => {
    const parsed = freezerFormSchema.safeParse({ name, drawerCount: drawers });
    if (!parsed.success) {
      const issues = parsed.error.issues;
      return setError(Object.fromEntries(issues.map(i => [String(i.path[0]), i.message])));
    }
    const { drawerCount } = parsed.data;
    if (move === null && drawerCount < highestUsed)
      return setError({ drawerCount: `In Schublade ${highestUsed} liegt noch etwas. Räume sie zuerst um.` });
    const hid = household!.id;
    if (freezer)
      run(
        updateFreezer(hid, freezer.id, parsed.data.name, drawerCount, move ?? undefined),
        'Truhe konnte nicht gespeichert werden.'
      );
    else run(createFreezer(hid, parsed.data.name, parsed.data.drawerCount, Math.max(-1, ...freezers.map(f => f.sortOrder)) + 1));
    notify(freezer ? 'Truhe gespeichert' : 'Truhe angelegt', { severity: 'success' });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={freezer ? freezer.name : 'Neue Truhe'}
      actions={
        <>
          {freezer && (
            <Button color="error" sx={{ flex: 1 }} onClick={() => setConfirm(true)}>
              Löschen
            </Button>
          )}
          <Button variant="contained" sx={{ flex: 1 }} onClick={save}>
            Speichern
          </Button>
        </>
      }>
      <Stack spacing={3} sx={{ pt: 1 }}>
        <TextField label="Name" value={name} onChange={e => setName(e.target.value)} error={Boolean(error.name)} helperText={error.name} />
        <div>
          <NumberStepper label="Schubladen" value={drawers} onChange={setDrawers} min={0} max={MAX_DRAWERS} />
          {drawers === 0 && (
            <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
              Ohne Schubladen liegt alles in einem großen Fach.
              {move && move.itemIds.length > 0 && ` ${entries(move.itemIds.length, 'wird', 'werden')} beim Speichern dorthin verschoben.`}
            </Typography>
          )}
          {move && move.to === 1 && move.itemIds.length > 0 && (
            <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
              {entries(move.itemIds.length, 'landet', 'landen')} beim Speichern in Schublade 1. Danach kannst du umräumen.
            </Typography>
          )}
          {error.drawerCount && (
            <Typography color="error" variant="body2" sx={{ mt: 1 }}>
              {error.drawerCount}
            </Typography>
          )}
        </div>
      </Stack>
      {freezer && (
        <ConfirmDialog
          open={confirm}
          title={`${freezer.name} löschen?`}
          message={
            inside.length
              ? `Die Truhe und alle ${inside.length} Einträge darin werden endgültig gelöscht.`
              : 'Die leere Truhe wird gelöscht.'
          }
          confirmLabel="Endgültig löschen"
          destructive
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            run(deleteFreezer(household!.id, freezer.id, inside.map(i => i.id)));
            notify(`${freezer.name} gelöscht`);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

const drawerText = (n: number) => (n === 0 ? 'Keine Schubladen' : n === 1 ? '1 Schublade' : `${n} Schubladen`);
const entries = (n: number, one: string, many: string) => (n === 1 ? `1 Eintrag ${one}` : `${n} Einträge ${many}`);
