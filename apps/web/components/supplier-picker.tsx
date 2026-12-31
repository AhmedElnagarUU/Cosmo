'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { normalizeSearch } from '@cosmo/shared';
import { Star } from './ui';

export interface PickedSupplier {
  id: string;
  name: string;
}

// Write a part of the name and choose. The last line adds a new supplier with what was written.
export function SupplierPicker({ suppliers, value, onPick, onNew }: { suppliers: PickedSupplier[]; value: PickedSupplier | null; onPick: (s: PickedSupplier | null) => void; onNew: (name: string) => void }) {
  const t = useTranslations('receipts');
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wanted = normalizeSearch(q);
  const found = suppliers.filter((s) => normalizeSearch(s.name).includes(wanted));
  const choose = (s: PickedSupplier) => {
    onPick(s);
    setQ('');
    setOpen(false);
  };

  return (
    <div className="relative space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {t('chooseSupplier')}
        <Star />
      </label>
      <input
        id={id}
        className="field"
        type="search"
        autoComplete="off"
        placeholder={t('searchSupplier')}
        value={value ? value.name : q}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          if (value) onPick(null);
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key !== 'Enter' || value) return;
          e.preventDefault();
          if (wanted && found.length === 1) choose(found[0]!);
        }}
      />
      {open && !value && (
        // The box keeps the focus while a line is pressed, so the list does not close first
        <ul className="card absolute inset-x-0 z-10 mt-1 max-h-72 overflow-y-auto shadow-lg" onMouseDown={(e) => e.preventDefault()}>
          {found.map((s) => (
            <li key={s.id}>
              <button type="button" className="w-full px-3 py-2 text-start font-medium hover:bg-black/5" onClick={() => choose(s)}>
                {s.name}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="w-full px-3 py-2 text-start font-semibold text-[var(--brand-text)] hover:bg-black/5"
              onClick={() => {
                onNew(q.trim());
                setQ('');
                setOpen(false);
              }}
            >
              {t('newSupplier')}
              {q.trim() && `: ${q.trim()}`}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
