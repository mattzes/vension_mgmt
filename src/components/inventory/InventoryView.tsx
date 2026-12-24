'use client';

import { Fragment, useMemo, useState } from 'react';
import NextLink from 'next/link';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Fab from '@mui/material/Fab';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import SortRounded from '@mui/icons-material/SortRounded';
import { useData } from '@/components/DataProvider';
import { Sheet } from '@/components/Sheet';
import { useLookup } from '@/hooks/useLookup';
import { formatEuro, formatMonth, formatQuantity, formatWeight, totalWeightG } from '@/lib/format';
import type { Item } from '@/lib/schema';
import { ItemDetails } from './ItemDetails';
import { ItemForm } from './ItemForm';

const ALL = '__all__';
const FREEZER_KEY = 'vension.inventory.freezer';
const SORT_KEY = 'vension.inventory.sort';
const COLLAPSED_KEY = 'vension.inventory.collapsed';

const readCollapsed = (hid: string): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`${COLLAPSED_KEY}.${hid}`) ?? '[]');
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
};

type Sort = 'drawer' | 'oldest' | 'newest';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'drawer', label: 'Schublade' },
  { id: 'oldest', label: 'Älteste zuerst' },
  { id: 'newest', label: 'Neueste zuerst' },
];
const isSort = (v: string | null): v is Sort => SORTS.some(s => s.id === v);

type Group = { key: string; title: string; items: Item[] };

export function InventoryView() {
  const { household, freezers, animals, items, dataReady } = useData();
  const lookup = useLookup();
  const theme = useTheme();
  const twoPane = useMediaQuery(theme.breakpoints.up('md'));

  // chosen freezer, remembered per household on this device
  const [choice, setChoice] = useState<{ hid: string; id: string } | null>(null);
  const [search, setSearch] = useState('');
  // sort order, remembered on this device
  const [sortChoice, setSortChoice] = useState<Sort | null>(null);
  const storedSort = localStorage.getItem(SORT_KEY);
  const sort: Sort = sortChoice ?? (isSort(storedSort) ? storedSort : 'drawer');
  const chooseSort = (s: Sort) => {
    setSortChoice(s);
    localStorage.setItem(SORT_KEY, s);
  };
  const [animalFilter, setAnimalFilter] = useState<string | null>(null);
  // collapsed groups (drawers or months), remembered per household on this device
  const [collapsedChoice, setCollapsedChoice] = useState<{ hid: string; keys: string[] } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; item: Item | null }>({ open: false, item: null });

  const hid = household?.id ?? '';
  const freezerId = choice?.hid === hid ? choice.id : (localStorage.getItem(`${FREEZER_KEY}.${hid}`) ?? ALL);
  const chooseFreezer = (id: string) => {
    setChoice({ hid, id });
    localStorage.setItem(`${FREEZER_KEY}.${hid}`, id);
  };
  // a remembered freezer that was deleted falls back to "all"
  const activeFreezer = freezerId === ALL ? null : (freezers.find(f => f.id === freezerId) ?? null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i => {
      if (activeFreezer && i.freezerId !== activeFreezer.id) return false;
      if (animalFilter && i.animalId !== animalFilter) return false;
      if (!q) return true;
      return [lookup.animalName(i), lookup.partName(i), i.reservedFor ?? ''].some(s => s.toLowerCase().includes(q));
    });
  }, [items, activeFreezer, animalFilter, search, lookup]);

  const groups = useMemo<Group[]>(() => {
    const byKey = new Map<string, Group>();
    const add = (key: string, title: string, i: Item) => {
      if (!byKey.has(key)) byKey.set(key, { key, title, items: [] });
      byKey.get(key)!.items.push(i);
    };
    const byName = (a: Item, b: Item) =>
      lookup.animalName(a).localeCompare(lookup.animalName(b), 'de') ||
      lookup.partName(a).localeCompare(lookup.partName(b), 'de');

    if (sort === 'drawer') {
      const order = (i: Item) =>
        `${String(freezers.findIndex(f => f.id === i.freezerId)).padStart(3, '0')}-${i.drawer === null ? '999' : String(i.drawer).padStart(3, '0')}`;
      for (const i of [...filtered].sort((a, b) => order(a).localeCompare(order(b)) || byName(a, b))) {
        const drawer = i.drawer === null ? 'Ohne Schublade' : `Schublade ${i.drawer}`;
        add(
          `${i.freezerId}:${i.drawer}`,
          activeFreezer || freezers.length < 2 ? drawer : `${lookup.freezerName(i.freezerId)} · ${drawer}`,
          i
        );
      }
    } else {
      const dir = sort === 'oldest' ? 1 : -1;
      for (const i of [...filtered].sort((a, b) => dir * (a.frozenAt.toMillis() - b.frozenAt.toMillis()) || byName(a, b))) {
        const d = i.frozenAt.toDate();
        add(`${d.getFullYear()}-${d.getMonth()}`, formatMonth(d), i);
      }
    }
    return [...byKey.values()];
  }, [filtered, freezers, activeFreezer, lookup, sort]);

  const collapsed = new Set(collapsedChoice?.hid === hid ? collapsedChoice.keys : readCollapsed(hid));
  const searching = search.trim() !== '';
  const isCollapsed = (key: string) => !searching && collapsed.has(key);
  const saveCollapsed = (keys: string[]) => {
    setCollapsedChoice({ hid, keys });
    localStorage.setItem(`${COLLAPSED_KEY}.${hid}`, JSON.stringify(keys));
  };
  const toggleGroup = (key: string) =>
    saveCollapsed(collapsed.has(key) ? [...collapsed].filter(k => k !== key) : [...collapsed, key]);

  const summary = useMemo(() => {
    const values = filtered.map(lookup.value);
    return {
      packages: filtered.reduce((n, i) => n + i.count, 0),
      weightG: totalWeightG(filtered),
      valueCents: values.reduce<number>((n, v) => n + (v ?? 0), 0),
      unpriced: values.filter(v => v === null).length,
    };
  }, [filtered, lookup]);

  const selected = items.find(i => i.id === selectedId) ?? null;
  const usedAnimals = animals.filter(a => items.some(i => i.animalId === a.id));
  const openNew = () => setForm({ open: true, item: null });
  const openEdit = (item: Item) => setForm({ open: true, item });

  if (!dataReady) return <LoadingList />;
  if (freezers.length === 0 || animals.length === 0) return <SetupHint noFreezers={freezers.length === 0} />;

  const list = (
    <Box>
      {/* filters */}
      <Box sx={{ px: 2, pt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {freezers.length > 1 && (
          <Box sx={{ display: 'flex', gap: 1, overflowX: 'auto', mx: -2, px: 2, scrollbarWidth: 'none' }}>
            {[{ id: ALL, name: 'Alle Truhen' }, ...freezers].map(f => (
              <Chip
                key={f.id}
                label={f.name}
                color={(activeFreezer?.id ?? ALL) === f.id ? 'primary' : 'default'}
                variant={(activeFreezer?.id ?? ALL) === f.id ? 'filled' : 'outlined'}
                onClick={() => chooseFreezer(f.id)}
                sx={{ flexShrink: 0 }}
              />
            ))}
          </Box>
        )}
        <TextField
          size="small"
          placeholder="Suchen: Tier, Fleischart, Person"
          value={search}
          onChange={e => setSearch(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Suchen', type: 'search' },
          }}
        />
        {usedAnimals.length > 1 && (
          <Box sx={{ display: 'flex', gap: 1, overflowX: 'auto', mx: -2, px: 2, scrollbarWidth: 'none' }}>
            {usedAnimals.map(a => (
              <Chip
                key={a.id}
                size="small"
                label={a.name}
                color={animalFilter === a.id ? 'secondary' : 'default'}
                variant={animalFilter === a.id ? 'filled' : 'outlined'}
                onClick={() => setAnimalFilter(animalFilter === a.id ? null : a.id)}
                sx={{ flexShrink: 0 }}
              />
            ))}
          </Box>
        )}
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, overflowX: 'auto', mx: -2, px: 2, scrollbarWidth: 'none' }}
        >
          <SortRounded fontSize="small" color="action" sx={{ flexShrink: 0 }} aria-hidden />
          {SORTS.map(o => (
            <Chip
              key={o.id}
              size="small"
              label={o.label}
              color={sort === o.id ? 'primary' : 'default'}
              variant={sort === o.id ? 'filled' : 'outlined'}
              onClick={() => chooseSort(o.id)}
              aria-pressed={sort === o.id}
              sx={{ flexShrink: 0 }}
            />
          ))}
        </Box>
      </Box>

      {/* summary */}
      <Paper
        variant="outlined"
        sx={{ mx: 2, mt: 2, p: 1.5, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', textAlign: 'center' }}
      >
        <Stat label="Pakete" value={String(summary.packages)} />
        <Stat label="Gewicht" value={formatWeight(summary.weightG)} />
        <Stat
          label="Wert"
          value={formatEuro(summary.valueCents)}
          hint={summary.unpriced ? `${summary.unpriced} ohne Preis` : undefined}
        />
      </Paper>

      {/* grouped list */}
      {groups.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 6, px: 2 }}>
          <Typography color="text.secondary">
            {items.length === 0 ? 'Noch nichts eingefroren.' : 'Keine Treffer.'}
          </Typography>
          {items.length === 0 && (
            <Button variant="contained" sx={{ mt: 2 }} startIcon={<AddRounded />} onClick={openNew}>
              Ersten Eintrag anlegen
            </Button>
          )}
        </Box>
      ) : (
        <>
          <List sx={{ pt: 0 }}>
            {groups.map(g => {
              const closed = isCollapsed(g.key);
              return (
                <Fragment key={g.key}>
                  <ListSubheader
                    disableGutters
                    sx={{
                      bgcolor: 'background.default',
                      top: { xs: 'calc(56px + env(safe-area-inset-top))', sm: 'calc(64px + env(safe-area-inset-top))' },
                    }}
                  >
                    <ButtonBase
                      onClick={() => toggleGroup(g.key)}
                      aria-expanded={!closed}
                      sx={{
                        width: '100%',
                        justifyContent: 'flex-start',
                        px: 2,
                        minHeight: 44,
                        textAlign: 'left',
                        font: 'inherit',
                        fontWeight: 700,
                        color: 'text.secondary',
                      }}
                    >
                      <ExpandMoreRounded
                        fontSize="small"
                        sx={{ mr: 1, transition: 'transform 150ms', transform: closed ? 'rotate(-90deg)' : 'none' }}
                        aria-hidden
                      />
                      <Box
                        component="span"
                        sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {g.title}
                      </Box>
                      <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1, flexShrink: 0 }}>
                        {g.items.reduce((n, i) => n + i.count, 0)} Pakete
                      </Typography>
                    </ButtonBase>
                  </ListSubheader>
                  {!closed &&
                    g.items.map(i => (
                      <ItemRow
                        key={i.id}
                        item={i}
                        showLocation={sort !== 'drawer'}
                        showFreezer={!activeFreezer && freezers.length > 1}
                        selected={twoPane && i.id === selectedId}
                        onClick={() => setSelectedId(i.id)}
                      />
                    ))}
                </Fragment>
              );
            })}
          </List>
        </>
      )}
    </Box>
  );

  return (
    <>
      {twoPane ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 380px', gap: 3, pr: 3 }}>
          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 2, pt: 2 }}>
              <Button variant="contained" startIcon={<AddRounded />} onClick={openNew}>
                Neuer Eintrag
              </Button>
            </Box>
            {list}
          </Box>
          <Box sx={{ position: 'sticky', top: 88, alignSelf: 'start', pt: 2 }}>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              {selected ? (
                <ItemDetails item={selected} onEdit={() => openEdit(selected)} onDone={() => setSelectedId(null)} />
              ) : (
                <Typography color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
                  Wähle links einen Eintrag aus.
                </Typography>
              )}
            </Paper>
          </Box>
        </Box>
      ) : (
        <>
          {list}
          <Fab
            color="primary"
            aria-label="Neuer Eintrag"
            onClick={openNew}
            sx={{ position: 'fixed', right: 16, bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
          >
            <AddRounded />
          </Fab>
          <Sheet open={Boolean(selected)} onClose={() => setSelectedId(null)} title="Details">
            {selected && (
              <ItemDetails
                item={selected}
                onEdit={() => {
                  setSelectedId(null);
                  openEdit(selected);
                }}
                onDone={() => setSelectedId(null)}
              />
            )}
          </Sheet>
        </>
      )}
      <ItemForm
        open={form.open}
        item={form.item}
        defaultFreezerId={activeFreezer?.id}
        onClose={() => setForm({ open: false, item: null })}
      />
    </>
  );
}

function ItemRow({
  item,
  showLocation,
  showFreezer,
  selected,
  onClick,
}: {
  item: Item;
  showLocation: boolean; // date-sorted list: the month is the group heading, show where the item is instead
  showFreezer: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  const lookup = useLookup();
  const animal = lookup.animalName(item);
  const value = lookup.value(item);
  return (
    <ListItemButton selected={selected} onClick={onClick} sx={{ px: 2 }}>
      <ListItemAvatar sx={{ minWidth: 52 }}>
        <Avatar sx={{ bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 700, width: 40, height: 40 }}>
          {animal.slice(0, 1).toUpperCase()}
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        primary={`${animal} · ${lookup.partName(item)}`}
        secondary={`${formatQuantity(item)} · ${showLocation ? location(item, showFreezer, lookup.freezerName) : formatMonth(item.frozenAt.toDate())}`}
        slotProps={{ primary: { sx: { fontWeight: 600 }, noWrap: true }, secondary: { noWrap: true } }}
      />
      <Box sx={{ textAlign: 'right', ml: 1, flexShrink: 0 }}>
        <Typography sx={{ fontWeight: 600 }}>{value === null ? '–' : formatEuro(value)}</Typography>
        {item.reservedFor && (
          <Chip
            size="small"
            color="secondary"
            variant="outlined"
            label={item.reservedFor}
            sx={{ mt: 0.5, maxWidth: 110, height: 22 }}
          />
        )}
      </Box>
    </ListItemButton>
  );
}

const location = (item: Item, withFreezer: boolean, freezerName: (id: string) => string) => {
  const drawer = item.drawer === null ? 'ohne Schublade' : `Schublade ${item.drawer}`;
  return withFreezer ? `${freezerName(item.freezerId)}, ${drawer}` : drawer;
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 700 }}>{value}</Typography>
      {hint && (
        <Typography variant="caption" color="warning.main">
          {hint}
        </Typography>
      )}
    </Box>
  );
}

function LoadingList() {
  return (
    <Box sx={{ p: 2 }}>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={56} sx={{ mb: 1 }} />
      ))}
    </Box>
  );
}

function SetupHint({ noFreezers }: { noFreezers: boolean }) {
  return (
    <Box sx={{ textAlign: 'center', py: 8, px: 3 }}>
      <Typography variant="h6">{noFreezers ? 'Lege zuerst eine Truhe an' : 'Lege zuerst Preise an'}</Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        {noFreezers
          ? 'Damit du weißt, wo dein Fleisch liegt.'
          : 'Tierarten und Fleischarten mit Preis – daraus wählst du beim Einfrieren.'}
      </Typography>
      <Button variant="contained" component={NextLink} href={noFreezers ? '/freezers' : '/prices'}>
        {noFreezers ? 'Truhe anlegen' : 'Preise anlegen'}
      </Button>
    </Box>
  );
}
