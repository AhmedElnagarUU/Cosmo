'use client';

import { useEffect } from 'react';

// Loads a page again every 30 seconds, like the numbers in the menu, and when the person comes back to it
export function useFresh(reload: () => unknown) {
  useEffect(() => {
    const again = () => document.visibilityState === 'visible' && void reload();
    const id = setInterval(again, 30_000);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', again);
    };
  }, [reload]);
}
