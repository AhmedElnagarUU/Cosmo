'use client';

import { useEffect, useState } from 'react';
import { get } from './api';
import { useLoad } from './use-load';

const SIZE = 50;

// A long list, 50 at a time, with "show more". query starts with its first name, for example "type=order".
export function usePages<R extends { items: unknown[] }>(path: string, query: string) {
  const [pages, setPages] = useState(1);
  useEffect(() => setPages(1), [query]);
  const { data, error, reload } = useLoad(async () => {
    const all = await Promise.all(Array.from({ length: pages }, (_, i) => get<R>(`${path}?limit=${SIZE}&page=${i + 1}${query && `&${query}`}`)));
    return { ...all[0]!, items: all.flatMap((x) => x.items), more: all.at(-1)!.items.length === SIZE } as R & { more: boolean };
  }, [path, query, pages]);
  return { data, error, reload, showMore: () => setPages((n) => n + 1) };
}
