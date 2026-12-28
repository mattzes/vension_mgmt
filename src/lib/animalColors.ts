import type { Theme } from '@mui/material/styles';
// Fixed palette for animal avatars (households/{hid}/animals.color). Keys are stored; firestore.rules
// accepts exactly these keys. Each colour has a light and a dark shade so the avatars stay readable.
export const ANIMAL_COLORS = {
  red: { label: 'Rot', light: '#c62828', dark: '#ef9a9a' },
  orange: { label: 'Orange', light: '#d84315', dark: '#ffab91' },
  amber: { label: 'Gelb', light: '#9a6700', dark: '#ffd54f' },
  green: { label: 'Grün', light: '#2e7d32', dark: '#a5d6a7' },
  teal: { label: 'Türkis', light: '#00796b', dark: '#80cbc4' },
  blue: { label: 'Blau', light: '#1565c0', dark: '#90caf9' },
  purple: { label: 'Lila', light: '#6a1b9a', dark: '#ce93d8' },
  pink: { label: 'Pink', light: '#ad1457', dark: '#f48fb1' },
  brown: { label: 'Braun', light: '#6d4c41', dark: '#bcaaa4' },
} as const;

export type AnimalColor = keyof typeof ANIMAL_COLORS;

export const isAnimalColor = (v: unknown): v is AnimalColor => typeof v === 'string' && v in ANIMAL_COLORS;

// sx for an avatar filled with the colour: dark shade + white text in light mode, light shade + black text in dark mode
export const animalAvatarSx = (color: AnimalColor) => (theme: Theme) => ({
  bgcolor: ANIMAL_COLORS[color].light,
  color: '#fff',
  ...theme.applyStyles('dark', { bgcolor: ANIMAL_COLORS[color].dark, color: '#000' }),
});

export type AnimalBadge = { initials: string; color: AnimalColor };

const KEYS = Object.keys(ANIMAL_COLORS) as AnimalColor[];

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Two-letter initials that differ between the household's animals: "Rehwild"/"Rotwild" -> "Re"/"Ro",
// two words -> their first letters ("Wilde Ente" -> "WE"). On a clash the second letter moves on
// (alphabetically first keeps it: "Rehbock"/"Rehwild" -> "Re"/"Rh").
const initialsFor = (name: string, taken: Set<string>) => {
  const clean = name.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const letters = [...clean.replace(/[^\p{L}\p{N}]/gu, '')];
  const first = (letters[0] ?? '?').toUpperCase();
  const candidates = [
    ...(words.length > 1 ? [first + [...words[1]][0].toUpperCase()] : []),
    ...letters.slice(1).map(l => first + l.toLowerCase()),
  ];
  return candidates.find(c => !taken.has(c)) ?? candidates[0] ?? first;
};

// Initials and colour per animal. A chosen colour wins; the others get the free colours automatically,
// each starting at a slot derived from its id so adding an animal rarely recolours the others.
export const animalBadges = (animals: { id: string; name: string; color: AnimalColor | null }[]) => {
  const byName = [...animals].sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id));
  const takenInitials = new Set<string>();
  const used = new Set(animals.flatMap(a => (a.color ? [a.color] : [])));
  const badges = new Map<string, AnimalBadge>();
  for (const a of byName) {
    const initials = initialsFor(a.name, takenInitials);
    takenInitials.add(initials);
    badges.set(a.id, { initials, color: a.color ?? KEYS[0] });
  }
  for (const a of [...animals].filter(x => !x.color).sort((x, y) => x.id.localeCompare(y.id))) {
    const start = hash(a.id) % KEYS.length;
    const free = KEYS.map((_, i) => KEYS[(start + i) % KEYS.length]).find(k => !used.has(k)) ?? KEYS[start];
    used.add(free);
    badges.get(a.id)!.color = free;
  }
  return badges;
};
