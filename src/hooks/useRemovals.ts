'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { firestore } from '@/lib/firebase';
import type { Removal } from '@/lib/schema';

// Live list of the household's take-outs, newest first. Only used on the statistics page, so the
// app does not load the whole history everywhere. Pending server timestamps are estimated, so a
// take-out made offline shows up right away.
export const useRemovals = (hid: string | null) => {
  const [state, setState] = useState<{ hid: string; data: Removal[] } | null>(null);
  useEffect(() => {
    if (!hid) return;
    return onSnapshot(
      collection(firestore(), 'households', hid, 'removals'),
      s =>
        setState({
          hid,
          data: s.docs
            .map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as Removal)
            .sort((a, b) => b.at.toMillis() - a.at.toMillis()),
        }),
      e => console.error(e)
    );
  }, [hid]);
  // snapshots are tagged with their household, so switching households never shows the old list
  return state && state.hid === hid ? { removals: state.data, ready: true } : { removals: [] as Removal[], ready: false };
};
