'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import NextLink from 'next/link';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Fab from '@mui/material/Fab';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import SortRounded from '@mui/icons-material/SortRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import VisibilityOffRounded from '@mui/icons-material/VisibilityOffRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import { useData } from '@/components/DataProvider';
import { Sheet } from '@/components/Sheet';
import { useLookup } from '@/hooks/useLookup';
import { animalColorSx } from '@/lib/animalColors';
import { formatEuro, formatMonth, formatQuantity, freeCount, reservedCount } from '@/lib/format';
import type { Item } from '@/lib/schema';
import { ItemDetails } from './ItemDetails';
import { ItemForm } from './ItemForm';

const ALL = '__all__';
const FREEZER_KEY = 'vension.inventory.freezer';
const SORT_KEY = 'vension.inventory.sort';
const SHOW_PRIVATE_KEY = 'vension.inventory.showPrivate';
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
  // show entries marked private, remembered on this device (default: shown)
  const [showPrivateChoice, setShowPrivateChoice] = useState<boolean | null>(null);
  const showPrivate = showPrivateChoice ?? localStorage.getItem(SHOW_PRIVATE_KEY) !== 'false';
  const toggleShowPrivate = () => {
    setShowPrivateChoice(!showPrivate);
    localStorage.setItem(SHOW_PRIVATE_KEY, String(!showPrivate));
  };
  // selected animals; empty = all. Ids of animals no longer in the inventory are ignored.
  const [animalFilter, setAnimalFilter] = useState<string[]>([]);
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
    const animalIds = new Set(animalFilter.filter(id => items.some(i => i.animalId === id)));
    return items.filter(i => {
      if (activeFreezer && i.freezerId !== activeFreezer.id) return false;
      if (!showPrivate && i.private) return false;
      if (animalIds.size > 0 && !animalIds.has(i.animalId)) return false;
      if (!q) return true;
      return [lookup.animalName(i), lookup.partName(i), ...i.reservations.map(r => r.name)].some(s =>
        s.toLowerCase().includes(q)
      );
    });
  }, [items, activeFreezer, animalFilter, search, lookup, showPrivate]);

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
        const freezerName = lookup.freezerName(i.freezerId);
        if (!lookup.hasDrawers(i.freezerId)) {
          // one big compartment: a single group named after the freezer
          add(`${i.freezerId}:all`, freezerName, i);
          continue;
        }
        const drawer = i.drawer === null ? 'Ohne Schublade' : `Schublade ${i.drawer}`;
        add(`${i.freezerId}:${i.drawer}`, activeFreezer || freezers.length < 2 ? drawer : `${freezerName} · ${drawer}`, i);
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

  const selected = items.find(i => i.id === selectedId) ?? null;
  const usedAnimals = animals.filter(a => items.some(i => i.animalId === a.id));
  // width of the animal column, so the cuts line up like at a tab stop
  const animalCh = Math.min(12, Math.max(4, ...usedAnimals.map(a => a.name.length)));
  const selectedAnimals = new Set(animalFilter.filter(id => usedAnimals.some(a => a.id === id)));
  const toggleAnimal = (id: string) =>
    setAnimalFilter(selectedAnimals.has(id) ? [...selectedAnimals].filter(a => a !== id) : [...selectedAnimals, id]);
  const openNew = () => setForm({ open: true, item: null });
  const openEdit = (item: Item) => setForm({ open: true, item });

  if (!dataReady) return <LoadingList />;
  if (freezers.length === 0 || animals.length === 0) return <SetupHint noFreezers={freezers.length === 0} />;

  const list = (
    <Box>
      {/* search on top, then filter categories and sort order, separated by thin lines */}
      <Box sx={{ px: 2, pt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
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
        {/* Stack skips the rows that are not rendered, so lines only appear between visible rows */}
        <Stack spacing={1} divider={<Divider flexItem />}>
          {freezers.length > 1 && (
            <ChipRow label="Truhe">
              {[{ id: ALL, name: 'Alle' }, ...freezers].map(f => (
                <Chip
                  key={f.id}
                  size="small"
                  label={f.name}
                  color={(activeFreezer?.id ?? ALL) === f.id ? 'primary' : 'default'}
                  variant={(activeFreezer?.id ?? ALL) === f.id ? 'filled' : 'outlined'}
                  onClick={() => chooseFreezer(f.id)}
                  aria-pressed={(activeFreezer?.id ?? ALL) === f.id}
                  sx={{ flexShrink: 0 }}
                />
              ))}
            </ChipRow>
          )}
          {usedAnimals.length > 1 && (
            <ChipRow label="Tierart">
              {[{ id: null, name: 'Alle' }, ...usedAnimals].map(a => {
                const on = a.id === null ? selectedAnimals.size === 0 : selectedAnimals.has(a.id);
                return (
                  <Chip
                    key={a.id ?? ALL}
                    size="small"
                    label={a.name}
                    color={on ? 'secondary' : 'default'}
                    variant={on ? 'filled' : 'outlined'}
                    onClick={() => (a.id === null ? setAnimalFilter([]) : toggleAnimal(a.id))}
                    aria-pressed={on}
                    sx={{ flexShrink: 0 }}
                  />
                );
              })}
            </ChipRow>
          )}
          <ChipRow label="Sortierung">
            {SORTS.map(o => (
              <Chip
                key={o.id}
                size="small"
                icon={sort === o.id ? <SortRounded /> : undefined}
                label={o.label}
                color={sort === o.id ? 'primary' : 'default'}
                variant={sort === o.id ? 'filled' : 'outlined'}
                onClick={() => chooseSort(o.id)}
                aria-pressed={sort === o.id}
                sx={{ flexShrink: 0 }}
              />
            ))}
            <Chip
              size="small"
              icon={showPrivate ? <VisibilityRounded /> : <VisibilityOffRounded />}
              label={showPrivate ? 'Private sichtbar' : 'Private ausgeblendet'}
              variant={showPrivate ? 'outlined' : 'filled'}
              onClick={toggleShowPrivate}
              aria-pressed={!showPrivate}
              sx={{ flexShrink: 0, ml: 'auto' }}
            />
          </ChipRow>
        </Stack>
      </Box>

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
          <List sx={{ pt: 1 }}>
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
                        animalCh={animalCh}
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
  animalCh,
  showLocation,
  showFreezer,
  selected,
  onClick,
}: {
  item: Item;
  animalCh: number;
  showLocation: boolean; // date-sorted list: the month is the group heading, show where the item is instead
  showFreezer: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  const lookup = useLookup();
  const animal = lookup.animalName(item);
  const value = lookup.value(item);
  // nothing left to take: every package is reserved
  const fullyReserved = item.reservations.length > 0 && freeCount(item) === 0;
  return (
    <ListItemButton
      selected={selected}
      onClick={onClick}
      aria-label={fullyReserved ? `${animal} · ${lookup.partName(item)}, alles reserviert` : undefined}
      sx={{
        px: 2,
        ...(fullyReserved && {
          bgcolor: 'action.hover',
          '& .MuiListItemText-root, & .item-value': { opacity: 0.55 },
        }),
      }}
    >
      <ListItemText
        primary={
          <Box component="span" sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, minWidth: 0 }}>
            <Box
              component="span"
              sx={[
                {
                  width: `calc(${animalCh}ch + 4px)`,
                  maxWidth: '40%',
                  flexShrink: 0,
                  color: 'text.secondary',
                  fontWeight: 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                },
                animalColorSx(lookup.animalById.get(item.animalId)?.color ?? null),
              ]}
            >
              {animal}
            </Box>
            <Box
              component="span"
              sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {lookup.partName(item)}
            </Box>
          </Box>
        }
        secondary={`${formatQuantity(item)} · ${showLocation ? location(item, showFreezer, lookup) : formatMonth(item.frozenAt.toDate())}`}
        slotProps={{ secondary: { noWrap: true } }}
      />
      <Box sx={{ textAlign: 'right', ml: 1, flexShrink: 0 }}>
        {item.private ? (
          <Typography
            className="item-value"
            color="text.secondary"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            <LockRounded fontSize="inherit" aria-hidden />
            privat
          </Typography>
        ) : (
          <Typography className="item-value" sx={{ fontWeight: 600 }}>
            {value === null ? '–' : formatEuro(value)}
          </Typography>
        )}
        {item.reservations.length > 0 && (
          <Chip
            size="small"
            color="secondary"
            variant="outlined"
            label={
              fullyReserved
                ? item.reservations.length === 1
                  ? item.reservations[0].name
                  : 'alles reserviert'
                : item.reservations.length === 1
                  ? `${item.reservations[0].name} · ${item.reservations[0].count}`
                  : `${reservedCount(item)} reserviert`
            }
            sx={{ mt: 0.5, maxWidth: 130, height: 22 }}
          />
        )}
      </Box>
    </ListItemButton>
  );
}

const location = (
  item: Item,
  withFreezer: boolean,
  { freezerName, hasDrawers }: { freezerName: (id: string) => string; hasDrawers: (id: string) => boolean }
) => {
  if (!hasDrawers(item.freezerId)) return freezerName(item.freezerId);
  const drawer = item.drawer === null ? 'ohne Schublade' : `Schublade ${item.drawer}`;
  return withFreezer ? `${freezerName(item.freezerId)}, ${drawer}` : drawer;
};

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

// One filter category (or the sort order); the chips scroll sideways.
function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box
      role="group"
      aria-label={label}
      sx={{ display: 'flex', gap: 1, overflowX: 'auto', mx: -2, px: 2, scrollbarWidth: 'none' }}
    >
      {children}
    </Box>
  );
}
