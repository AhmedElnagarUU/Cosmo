'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MAX_QUANTITY, quantityOf } from '@/lib/cart';
import { Icon } from './icon';

// −, a number that can be typed, and +. Used in the catalog and in the cart.
// With min 0, the minus at 1 removes the product.
export function QuantityStepper({ value, label, min = 1, onChange }: { value: number; label: string; min?: 0 | 1; onChange: (n: number) => void }) {
  const t = useTranslations('catalog');
  // What is being typed. An empty box waits for a number: it does not become 1 by itself.
  const [typed, setTyped] = useState<string | null>(null);
  const button = 'btn-round bg-[var(--line)] disabled:opacity-40';
  return (
    <div className="flex items-center gap-1" dir="ltr">
      <button type="button" aria-label={`${t('less')}: ${label}`} className={button} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon name="minus" size={18} />
      </button>
      <input
        className="field min-w-0 max-w-16 flex-1 !px-1 text-center"
        inputMode="numeric"
        aria-label={`${t('quantity')}: ${label}`}
        value={typed ?? value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setTyped(e.target.value);
          const n = quantityOf(e.target.value);
          if (n) onChange(n);
        }}
        onBlur={() => setTyped(null)}
      />
      <button type="button" aria-label={`${t('add')}: ${label}`} className={button} disabled={value >= MAX_QUANTITY} onClick={() => onChange(value + 1)}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}
