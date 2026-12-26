'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useName, type Named } from '@/lib/catalog';
import { Card, ErrorBox } from './ui';
import { ProductVisual } from './product-visual';

// A name and a photo the platform offers (C-106). Barcode, price, and the rest stay the wholesaler's own.
export interface Suggestion extends Named {
  id: string;
  imageUrl: string | null;
  thumbUrl: string | null;
}

export function SuggestionStart({ chosen, onPick, onClear, disabled }: { chosen: Suggestion | null; onPick: (s: Suggestion) => void; onClear: () => void; disabled: boolean }) {
  const t = useTranslations('suggestion');
  const name = useName();
  const [q, setQ] = useState('');
  const [result, setResult] = useState<{ q: string; items: Suggestion[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const term = q.trim();

  useEffect(() => {
    setError(null);
    if (term.length < 2) return;
    let stale = false; // an older answer must not replace a newer one
    const id = setTimeout(async () => {
      try {
        const data = await get<{ items: Suggestion[] }>(`/product-suggestions?q=${encodeURIComponent(term)}`);
        if (!stale) setResult({ q: term, items: data.items });
      } catch (e) {
        if (!stale) setError(e);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [term]);

  const items = term.length >= 2 ? (result?.items ?? []) : [];

  return (
    <Card className="space-y-3">
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t('title')}</span>
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ErrorBox error={error} />
      {term.length >= 2 && result?.q === term && items.length === 0 && <p className="muted text-sm">{t('none')}</p>}
      {items.length > 0 && (
        <ul className="max-h-72 divide-y divide-[var(--line)] overflow-y-auto">
          {items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 py-2 text-start"
                disabled={disabled}
                onClick={() => {
                  onPick(s);
                  setQ('');
                  setResult(null);
                }}
              >
                <ProductVisual src={s.thumbUrl} alt={name(s)} className="h-12 w-12 rounded-2xl" />
                <span className="min-w-0 flex-1 break-words">{name(s)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--soft-blue)] p-3">
          <ProductVisual src={chosen.thumbUrl} alt={name(chosen)} className="h-16 w-16 rounded-2xl" />
          <span className="min-w-0 flex-1 font-semibold break-words">{name(chosen)}</span>
          <button type="button" className="btn btn-secondary" disabled={disabled} onClick={onClear}>
            {t('clear')}
          </button>
        </div>
      )}
      <p className="muted text-xs">{t('hint')}</p>
    </Card>
  );
}
