'use client';

import { useEffect, useState } from 'react';

// Search text and page change together, so a new search never asks for page 3
export function useSearch() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1 });
  useEffect(() => {
    const id = setTimeout(() => setQuery((x) => (x.q === q ? x : { q, page: 1 })), 300);
    return () => clearTimeout(id);
  }, [q]);
  return { q, setQ, search: query.q, page: query.page, setPage: (page: number) => setQuery((x) => ({ ...x, page })) };
}
