'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError, get } from '@/lib/api';
import { beep, scannedCode } from '@/lib/scan';
import { useName, type Named } from '@/lib/catalog';
import { Meta } from './ui';

export interface PickedProduct extends Named {
  id: string;
  trackBatches?: boolean;
  costPrice?: string | null;
  barcode: string | null;
  packSize: string | null;
  productType?: 'medicine' | 'cosmetic';
  publicPrice?: string | null;
  strength?: string | null;
  inStock?: boolean;
}

// Search a product by name, barcode, or active ingredient, then pick it.
// A scanner types the barcode and presses Enter: then the product is picked at once.
// canAdd: the page has a button for a new product, so the "not found" note speaks of it.
export function ProductPicker({ placeholder, canAdd, onPick, onScan }: { placeholder: string; canAdd?: boolean; onPick: (p: PickedProduct) => void; onScan?: (p: PickedProduct) => void }) {
  const name = useName();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<PickedProduct[]>([]);
  // The words that found nothing
  const [none, setNone] = useState<string | null>(null);
  const t = useTranslations('scan');
  const [note, setNote] = useState<string | null>(null);
  // Several scans can wait for their answers, so each one uses the newest handler
  const picked = useRef(onPick);
  picked.current = onScan ?? onPick;

  async function scan(code: string) {
    setNote(null);
    setQ('');
    try {
      const found = (await get<{ items: PickedProduct[] }>(`/products?limit=1&barcode=${encodeURIComponent(code)}`)).items[0];
      beep(!!found);
      if (found) return picked.current(found);
      // Perhaps a person typed a name such as B12: keep it. A number is cleared for the next scan.
      if (!/^\d+$/.test(code)) setQ((now) => now || code);
      setNote(t('notFound', { code }));
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : t('failed', { code }));
    }
  }

  useEffect(() => {
    setNone(null);
    // An answer to older words must not replace the answer to newer ones
    let old = false;
    if (!q.trim()) {
      setItems([]);
      return;
    }
    const id = setTimeout(() => {
      get<{ items: PickedProduct[] }>(`/products?limit=8&q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (old) return;
          setItems(r.items);
          if (r.items.length === 0) setNone(q.trim());
        })
        .catch(() => !old && setItems([]));
    }, 250);
    return () => {
      old = true;
      clearTimeout(id);
    };
  }, [q]);

  return (
    <div className="relative">
      <input
        className="field"
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setNote(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          // Enter never sends the form around this box
          e.preventDefault();
          const code = scannedCode(e.currentTarget.value);
          if (code) void scan(code);
        }}
      />
      {note && (
        <p role="alert" className="mt-1 rounded-lg bg-[var(--soft-red)] px-3 py-2 text-sm">
          {note}
        </p>
      )}
      {none && !note && (
        <p role="status" className="mt-1 rounded-lg bg-[var(--soft-peach)] px-3 py-2 text-sm">
          {t(canAdd ? 'noneAdd' : 'none', { text: none })}
        </p>
      )}
      {items.length > 0 && (
        <ul className="card absolute inset-x-0 z-10 mt-1 max-h-72 overflow-y-auto shadow-lg">
          {items.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start hover:bg-black/5"
                onClick={() => {
                  onPick(p);
                  setQ('');
                  setItems([]);
                }}
              >
                <div className="font-medium">{name(p)}</div>
                <div className="muted text-xs">
                  <Meta items={[p.packSize, p.barcode]} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
