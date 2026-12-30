'use client';

import { useSearchParams } from 'next/navigation';

// The chosen list of a page, kept in its address (?tab=…). A line of the home page opens exactly
// its list, and "back" returns to the same one.
export function useTab<T extends string>(tabs: readonly T[], first: T) {
  const asked = useSearchParams().get('tab');
  const tab = tabs.find((x) => x === asked) ?? first;
  return [tab, (next: T) => window.history.replaceState(null, '', `?tab=${next}`)] as const;
}
