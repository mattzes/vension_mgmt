import type { Theme } from '@mui/material/styles';
// Fixed palette for animal names (households/{hid}/animals.color). Keys are stored; firestore.rules
// accepts exactly these keys. Each colour has a light and a dark shade so the text stays readable.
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

// sx for text in the animal's colour (light/dark shade); no colour = inherit
export const animalColorSx = (color: AnimalColor | null) => (theme: Theme) =>
  color ? { color: ANIMAL_COLORS[color].light, ...theme.applyStyles('dark', { color: ANIMAL_COLORS[color].dark }) } : {};
