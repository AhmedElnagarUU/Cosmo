'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

// Loads data for a screen and gives a way to load it again
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  // What the screen shows now. A slow answer for the tab before it must not replace the new list.
  const current = useRef(load);
  const last = useRef(0);

  const reload = useCallback(async () => {
    const turn = ++last.current;
    setLoading(true);
    try {
      const next = await current.current();
      if (turn !== last.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (turn !== last.current) return;
      setError(e instanceof ApiError ? e : new ApiError(0, 'SERVER_ERROR', String(e)));
    } finally {
      if (turn === last.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    current.current = load;
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload, setData };
}
