'use client';

import { useMemo } from 'react';
import { useData } from '@/components/DataProvider';
import { animalBadges } from '@/lib/animalColors';
import { itemValueCents } from '@/lib/format';
import type { Item } from '@/lib/schema';

// Resolves IDs to names / prices for display.
export const useLookup = () => {
  const { animals, freezers } = useData();
  return useMemo(() => {
    const animalById = new Map(animals.map(a => [a.id, a]));
    const freezerById = new Map(freezers.map(f => [f.id, f]));
    const badges = animalBadges(animals);
    const part = (item: Pick<Item, 'animalId' | 'partId'>) => animalById.get(item.animalId)?.parts[item.partId];
    return {
      animalById,
      freezerById,
      // two-letter initials + colour (chosen or automatic), unique within the household
      badge: (item: Pick<Item, 'animalId'>) => badges.get(item.animalId) ?? { initials: '?', color: 'brown' as const },
      animalName: (item: Pick<Item, 'animalId'>) => animalById.get(item.animalId)?.name ?? 'Unbekannt',
      partName: (item: Pick<Item, 'animalId' | 'partId'>) => part(item)?.name ?? 'Unbekannt',
      priceCents: (item: Pick<Item, 'animalId' | 'partId'>) => part(item)?.priceCents ?? null,
      value: (item: Item) => itemValueCents(item, part(item)?.priceCents),
      freezerName: (id: string) => freezerById.get(id)?.name ?? 'Unbekannte Truhe',
      // false for a freezer with one big compartment (drawerCount 0)
      hasDrawers: (id: string) => (freezerById.get(id)?.drawerCount ?? 0) > 0,
    };
  }, [animals, freezers]);
};
