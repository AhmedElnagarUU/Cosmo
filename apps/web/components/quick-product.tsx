'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { post } from '@/lib/api';
import type { PickedProduct } from './product-picker';
import { ErrorBox, Field, SelectField, fieldError } from './ui';

const EMPTY = { productType: 'medicine', nameAr: '', nameEn: '', sellingPrice: '', trackBatches: true };

// A product that is new to the catalog, added without leaving the invoice. Only the required fields (C-66).
export function QuickProduct({ onAdded }: { onAdded: (p: PickedProduct) => void }) {
  const t = useTranslations('products');
  const tR = useTranslations('receipts');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (!form) {
    return (
      <button type="button" className="btn btn-secondary" onClick={() => setForm(EMPTY)}>
        {tR('newProduct')}
      </button>
    );
  }
  return (
    <form
      className="space-y-3 rounded-lg border border-[var(--line)] p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          onAdded(await post<PickedProduct>('/products', form));
          setForm(null);
        } catch (err) {
          setError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <SelectField label={t('type')} value={form.productType} onChange={(e) => setForm({ ...form, productType: e.target.value })}>
        <option value="medicine">{t('medicine')}</option>
        <option value="cosmetic">{t('cosmetic')}</option>
      </SelectField>
      <Field label={t('nameAr')} required value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} error={fieldError(error, 'nameAr', tErr)} />
      <Field label={t('nameEn')} required dir="ltr" value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} error={fieldError(error, 'nameEn', tErr)} />
      <Field label={t('sellingPriceEgp')} required dir="ltr" inputMode="decimal" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} error={fieldError(error, 'sellingPrice', tErr)} />
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="h-5 w-5" checked={form.trackBatches} onChange={(e) => setForm({ ...form, trackBatches: e.target.checked })} />
        {t('trackBatches')}
      </label>
      <ErrorBox error={error} />
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy}>
          {tR('addProduct')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>
          {tApp('cancel')}
        </button>
      </div>
    </form>
  );
}
