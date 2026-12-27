'use client';

import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { Stat } from '@/components/Summary';
import { useRemovals } from '@/hooks/useRemovals';
import { centsToInput, formatEuro, formatWeight } from '@/lib/format';
import { parseEuroToCents } from '@/lib/price';
import { deleteRemoval, restoreRemoval, updateRemoval } from '@/lib/repo';
import type { Removal, RemovalKind } from '@/lib/schema';

const ALL = 'all';
const PAGE = 30;
const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long' });
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

const weightG = (r: Removal) => (r.unit === 'weight' && r.weightPerPackageG !== null ? r.weightPerPackageG * r.count : 0);

type Totals = { count: number; weightG: number; priceCents: number; valueCents: number; unpriced: number };
const emptyTotals = (): Totals => ({ count: 0, weightG: 0, priceCents: 0, valueCents: 0, unpriced: 0 });
const add = (t: Totals, r: Removal) => {
  t.count += r.count;
  t.weightG += weightG(r);
  t.priceCents += r.priceCents ?? 0;
  if (r.valueCents === null) t.unpriced++;
  else t.valueCents += r.valueCents;
};
// what a take-out is worth in the stats: sold = received, private = stored value
const amount = (r: Removal) => (r.kind === 'sold' ? (r.priceCents ?? 0) : (r.valueCents ?? 0));

export function StatsView() {
  const { household } = useData();
  const { removals, ready } = useRemovals(household?.id ?? null);
  const thisYear = new Date().getFullYear();
  const [period, setPeriod] = useState<string>(String(thisYear));
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<Removal | null>(null);

  const years = useMemo(
    () => [...new Set([thisYear, ...removals.map(r => r.at.toDate().getFullYear())])].sort((a, b) => b - a),
    [removals, thisYear]
  );
  const inPeriod = useMemo(
    () => (period === ALL ? removals : removals.filter(r => r.at.toDate().getFullYear() === Number(period))),
    [removals, period]
  );

  const stats = useMemo(() => {
    const sold = emptyTotals();
    const priv = emptyTotals();
    const byAnimal = new Map<string, { name: string; sold: number; private: number }>();
    const byMonth = new Map<number, { sold: number; private: number }>();
    for (const r of inPeriod) {
      add(r.kind === 'sold' ? sold : priv, r);
      const a = byAnimal.get(r.animalId) ?? { name: r.animalName, sold: 0, private: 0 };
      a[r.kind === 'sold' ? 'sold' : 'private'] += amount(r);
      byAnimal.set(r.animalId, a);
      const m = r.at.toDate().getMonth();
      const mm = byMonth.get(m) ?? { sold: 0, private: 0 };
      mm[r.kind === 'sold' ? 'sold' : 'private'] += amount(r);
      byMonth.set(m, mm);
    }
    return {
      sold,
      priv,
      animals: [...byAnimal.values()].sort((a, b) => b.sold + b.private - (a.sold + a.private)),
      months: [...byMonth.entries()]
        .sort(([a], [b]) => a - b)
        .map(([m, v]) => ({ label: monthName.format(new Date(2000, m, 1)), ...v })),
    };
  }, [inPeriod]);

  if (!household || !ready)
    return (
      <Box sx={{ p: 2 }}>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} variant="rounded" height={72} sx={{ mb: 1.5 }} />
        ))}
      </Box>
    );

  return (
    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 900, mx: 'auto' }}>
      <Box sx={{ display: 'flex', gap: 1, overflowX: 'auto', mx: -2, px: 2, scrollbarWidth: 'none' }}>
        {[...years.map(String), ALL].map(p => (
          <Chip
            key={p}
            size="small"
            label={p === ALL ? 'Gesamt' : p}
            color={period === p ? 'primary' : 'default'}
            variant={period === p ? 'filled' : 'outlined'}
            onClick={() => {
              setPeriod(p);
              setShown(PAGE);
            }}
            aria-pressed={period === p}
            sx={{ flexShrink: 0 }}
          />
        ))}
      </Box>

      {inPeriod.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
          {removals.length === 0
            ? 'Noch nichts entnommen. Wenn du im Inventar etwas entnimmst, wird es hier gezählt.'
            : 'In diesem Zeitraum wurde nichts entnommen.'}
        </Typography>
      ) : (
        <>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <TotalsCard
              title="Verkauft"
              t={stats.sold}
              money={stats.sold.priceCents}
              moneyLabel="Erlös"
              note={stats.sold.count ? `Hinterlegt: ${formatEuro(stats.sold.valueCents)}` : undefined}
            />
            <TotalsCard
              title="Privat verbraucht"
              t={stats.priv}
              money={stats.priv.valueCents}
              moneyLabel="Wert"
              hint={stats.priv.unpriced ? `${stats.priv.unpriced} ohne Preis` : undefined}
            />
          </Box>

          <Legend />
          <BarSection
            title="Nach Tierart"
            rows={stats.animals.map(a => ({ label: a.name, sold: a.sold, private: a.private }))}
          />
          {period !== ALL && <BarSection title="Nach Monat" rows={stats.months} />}

          <Box>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5, fontWeight: 600 }}>
              Entnahmen
            </Typography>
            <Paper variant="outlined">
              <List disablePadding>
                {inPeriod.slice(0, shown).map(r => (
                  <ListItemButton key={r.id} onClick={() => setEditing(r)} divider>
                    <ListItemText
                      primary={`${r.count} × ${r.animalName} · ${r.partName}`}
                      secondary={`${dateFmt.format(r.at.toDate())}${r.kind === 'sold' ? (r.buyer ? ` · an ${r.buyer}` : ' · verkauft') : ' · privat'}`}
                      slotProps={{ primary: { noWrap: true, sx: { fontWeight: 600 } }, secondary: { noWrap: true } }}
                    />
                    <Typography
                      sx={{ fontWeight: 600, ml: 1, flexShrink: 0 }}
                      color={r.kind === 'sold' ? 'text.primary' : 'text.secondary'}
                    >
                      {r.kind === 'sold'
                        ? formatEuro(r.priceCents ?? 0)
                        : r.valueCents === null
                          ? '–'
                          : formatEuro(r.valueCents)}
                    </Typography>
                  </ListItemButton>
                ))}
              </List>
            </Paper>
            {inPeriod.length > shown && (
              <Button fullWidth sx={{ mt: 1 }} onClick={() => setShown(n => n + PAGE)}>
                Mehr anzeigen ({inPeriod.length - shown})
              </Button>
            )}
          </Box>
        </>
      )}

      {editing && <EditRemovalSheet removal={editing} hid={household.id} onClose={() => setEditing(null)} />}
    </Box>
  );
}

function TotalsCard({
  title,
  t,
  money,
  moneyLabel,
  hint,
  note,
}: {
  title: string;
  t: Totals;
  money: number;
  moneyLabel: string;
  hint?: string;
  note?: string;
}) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Typography sx={{ fontWeight: 700, mb: 1 }}>{title}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', textAlign: 'center' }}>
        <Stat label="Pakete" value={String(t.count)} />
        <Stat label="Gewicht" value={formatWeight(t.weightG)} />
        <Stat label={moneyLabel} value={formatEuro(money)} hint={hint} note={note} />
      </Box>
    </Paper>
  );
}

function Legend() {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }} aria-hidden>
      {[
        { color: 'primary.main', label: 'Verkauft (Erlös)' },
        { color: 'secondary.main', label: 'Privat (Wert)' },
      ].map(l => (
        <Box key={l.label} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: l.color }} />
          <Typography variant="caption" color="text.secondary">
            {l.label}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}

// One row per label with a stacked bar (sold | private), scaled to the largest row.
function BarSection({ title, rows }: { title: string; rows: { label: string; sold: number; private: number }[] }) {
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.map(r => r.sold + r.private));
  return (
    <Box>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5, fontWeight: 600 }}>
        {title}
      </Typography>
      <Paper variant="outlined" sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {rows.map(r => (
          <Box key={r.label}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {r.label}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
                {formatEuro(r.sold)}
                {r.private > 0 && ` · privat ${formatEuro(r.private)}`}
              </Typography>
            </Box>
            <Box
              sx={{ display: 'flex', height: 8, mt: 0.5, borderRadius: 4, overflow: 'hidden', bgcolor: 'action.hover' }}
              role="img"
              aria-label={`${r.label}: verkauft ${formatEuro(r.sold)}, privat ${formatEuro(r.private)}`}
            >
              <Box sx={{ width: `${(r.sold / max) * 100}%`, bgcolor: 'primary.main' }} />
              <Box sx={{ width: `${(r.private / max) * 100}%`, bgcolor: 'secondary.main' }} />
            </Box>
          </Box>
        ))}
      </Paper>
    </Box>
  );
}

function EditRemovalSheet({ removal, hid, onClose }: { removal: Removal; hid: string; onClose: () => void }) {
  const { notify, run } = useFeedback();
  const [kind, setKind] = useState<RemovalKind>(removal.kind);
  const [price, setPrice] = useState(
    removal.priceCents !== null
      ? centsToInput(removal.priceCents)
      : removal.valueCents !== null
        ? centsToInput(removal.valueCents)
        : ''
  );
  const [buyer, setBuyer] = useState(removal.buyer ?? '');
  const [error, setError] = useState<string>();

  const save = () => {
    let priceCents: number | null = null;
    if (kind === 'sold') {
      priceCents = parseEuroToCents(price);
      if (priceCents === null) return setError('Bitte gib den erhaltenen Betrag an.');
      if (!Number.isFinite(priceCents)) return setError('Bitte gib einen Betrag wie 12,50 an.');
    }
    if (buyer.trim().length > 60) return setError('Der Name darf höchstens 60 Zeichen haben.');
    run(
      updateRemoval(hid, removal.id, { kind, priceCents, buyer: kind === 'sold' ? buyer : null }),
      'Konnte nicht gespeichert werden.'
    );
    notify('Entnahme gespeichert', { severity: 'success' });
    onClose();
  };

  const remove = () => {
    run(deleteRemoval(hid, removal.id), 'Konnte nicht gelöscht werden.');
    notify('Entnahme aus der Statistik gelöscht', { undo: () => run(restoreRemoval(hid, removal)) });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Entnahme bearbeiten"
      actions={
        <>
          <Button color="error" sx={{ flex: 1 }} startIcon={<DeleteOutlineRounded />} onClick={remove}>
            Löschen
          </Button>
          <Button variant="contained" sx={{ flex: 1 }} onClick={save}>
            Speichern
          </Button>
        </>
      }
    >
      <Stack spacing={3} sx={{ pt: 1 }}>
        <Box>
          <Typography sx={{ fontWeight: 600 }}>
            {removal.count} × {removal.animalName} · {removal.partName}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {dateFmt.format(removal.at.toDate())}
            {removal.valueCents !== null && ` · hinterlegter Wert ${formatEuro(removal.valueCents)}`}
          </Typography>
        </Box>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={kind}
          onChange={(_, v: RemovalKind | null) => v && setKind(v)}
        >
          <ToggleButton value="sold">Verkauft</ToggleButton>
          <ToggleButton value="private">Privat verbraucht</ToggleButton>
        </ToggleButtonGroup>
        {kind === 'sold' && (
          <>
            <TextField
              label={`Erhalten (gesamt für ${removal.count})`}
              value={price}
              onChange={e => {
                setPrice(e.target.value);
                setError(undefined);
              }}
              error={Boolean(error)}
              helperText={error}
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { endAdornment: <InputAdornment position="end">€</InputAdornment> },
              }}
            />
            <TextField label="An wen? (optional)" value={buyer} onChange={e => setBuyer(e.target.value)} />
          </>
        )}
        <Typography variant="caption" color="text.secondary">
          Ändert nur die Statistik, nicht das Inventar.
        </Typography>
      </Stack>
    </Sheet>
  );
}
