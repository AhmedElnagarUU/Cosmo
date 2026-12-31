'use client';

import { useTranslations } from 'next-intl';
import { applyDiscount } from '@cosmo/shared';
import { Field, Money, fieldError } from './ui';

export interface PriceValue {
  by: 'price' | 'discount';
  sellingPrice: string;
  publicPrice: string;
  discountPercent: string;
}

// C-113: the selling price is written, or it is the public price minus a discount.
// The result is only shown here. The backend calculates it again.
export function PriceFields({ value, onChange, medicine, error, label }: { value: PriceValue; onChange: (v: Partial<PriceValue>) => void; medicine: boolean; error: unknown; label: string }) {
  const t = useTranslations('products');
  const tErr = useTranslations('errors');
  const ready = /^\d{1,10}(\.\d{1,2})?$/.test(value.publicPrice.trim()) && /^\d{1,2}(\.\d{1,2})?$/.test(value.discountPercent.trim()) && Number(value.discountPercent) > 0;
  const byDiscount = medicine && value.by === 'discount';
  return (
    <div className="space-y-3 md:col-span-2">
      {medicine && (
        <div className="flex flex-wrap gap-2">
          {(['price', 'discount'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={value.by === k} className="chip" onClick={() => onChange({ by: k })}>
              {t(k === 'price' ? 'byPrice' : 'byDiscount')}
            </button>
          ))}
        </div>
      )}
      {byDiscount ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('publicPrice')} required dir="ltr" inputMode="decimal" value={value.publicPrice} onChange={(e) => onChange({ publicPrice: e.target.value })} error={fieldError(error, 'medicine.publicPrice', tErr) ?? fieldError(error, 'publicPrice', tErr)} />
            <Field label={t('pharmacistDiscount')} required dir="ltr" inputMode="decimal" value={value.discountPercent} onChange={(e) => onChange({ discountPercent: e.target.value })} error={fieldError(error, 'medicine.discountPercent', tErr) ?? fieldError(error, 'discountPercent', tErr)} />
          </div>
          <p aria-live="polite" className="font-semibold">
            {ready && (
              <>
                {t('pharmacyPays')} <Money v={applyDiscount(value.publicPrice.trim(), value.discountPercent.trim())} />
              </>
            )}
          </p>
        </>
      ) : (
        <Field label={label} required dir="ltr" inputMode="decimal" value={value.sellingPrice} onChange={(e) => onChange({ sellingPrice: e.target.value })} error={fieldError(error, 'sellingPrice', tErr)} />
      )}
    </div>
  );
}
