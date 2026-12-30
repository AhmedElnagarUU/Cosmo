'use client';

import { createContext, useContext } from 'react';
import { can, type Action } from '@cosmo/shared';
import type { Me } from './api';

export const MeContext = createContext<{ me: Me; reloadMe: () => Promise<void>; reloadCounts: () => void } | null>(null);

export function useMe() {
  const v = useContext(MeContext);
  if (!v) throw new Error('useMe outside the app layout');
  return v;
}

// What this person may do, by their boxes (C-64). A customer has none.
export const may = (me: Me, action: Action) => can(me, action);
