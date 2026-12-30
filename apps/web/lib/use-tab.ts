'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

// The chosen list of a page, kept in its address (?tab=…). A line of the home page opens exactly
// its list, and "back" returns to the same one.
export function useTab<T extends string>(tabs: readonly T[], first: T) {
  const asked = useSearchParams().get('tab');
  const tab = tabs.find((x) => x === asked) ?? first;
  // On a narrow phone the chosen tab may be outside the screen
  useEffect(() => {
    // Without the braces this breaks: newer browsers return a promise here, and React would call it
    void document.querySelector('.chips [aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [tab]);
  return [tab, (next: T) => window.history.replaceState(null, '', `?tab=${next}`)] as const;
}
