'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

// Numbers, money, and dates in the language of the screen
export function useFormat() {
  const locale = useLocale() === 'ar' ? 'ar-EG' : 'en-GB';
  return {
    number: (n: number) => new Intl.NumberFormat(locale).format(n),
    money: (n: number | string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' }).format(Number(n)),
    date: (d: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(d)),
    dateTime: (d: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)),
  };
}

// The search box and the page number. A new search starts again from page 1.
export function useSearch() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (q === search) return;
    const id = setTimeout(() => {
      setSearch(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q, search]);

  return { q, setQ, search, page, setPage };
}

export function query(params: Record<string, string | number | undefined>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v));
  return s.toString();
}

export function Pager({ data, onPage }: { data: Page<unknown> | null; onPage: (page: number) => void }) {
  const t = useTranslations('admin.pager');
  const f = useFormat();
  if (!data) return null;
  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="muted">
        {t('total')}: {f.number(data.total)}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
            {t('previous')}
          </button>
          <span>
            {f.number(data.page)} / {f.number(pages)}
          </span>
          <button type="button" className="btn btn-secondary" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>
            {t('next')}
          </button>
        </span>
      )}
    </div>
  );
}

export function WarehouseSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const t = useTranslations('admin');
  const { data } = useLoad(() => get<Page<{ id: string; name: string }>>('/platform/wholesalers?limit=100'));
  return (
    <select className="field" aria-label={t('warehouse')} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('allWarehouses')}</option>
      {data?.items.map((w) => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  );
}
