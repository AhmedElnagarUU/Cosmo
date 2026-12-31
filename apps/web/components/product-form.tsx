'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useName, type ListItem, type Product } from '@/lib/catalog';
import { PriceFields } from './price-fields';
import { ErrorBox, Field, SelectField, fieldError } from './ui';

// One form for "add product" and "edit product" (C-66).
// The two names and the selling price are required. Everything else waits, closed, under "More details".
// Prices are set only when the product is created. Later, only the owner changes them.

export interface ProductFormValue {
  productType: 'medicine' | 'cosmetic';
  nameAr: string;
  nameEn: string;
  barcode: string;
  brandId: string;
  categoryId: string;
  unit: string;
  packSize: string;
  costPrice: string;
  sellingPrice: string;
  priceBy: 'price' | 'discount';
  description: string;
  trackBatches: boolean;
  medicine: { activeIngredient: string; strength: string; dosageFormId: string; storage: '' | 'room' | 'fridge'; publicPrice: string; discountPercent: string; registrationNumber: string; needsPrescription: boolean | null };
  cosmetic: { shadeName: string; shadeNumber: string; suitableFor: string; periodAfterOpeningMonths: string };
}

export const emptyProduct: ProductFormValue = {
  productType: 'medicine',
  nameAr: '',
  nameEn: '',
  barcode: '',
  brandId: '',
  categoryId: '',
  unit: '',
  packSize: '',
  costPrice: '',
  sellingPrice: '',
  priceBy: 'price',
  description: '',
  trackBatches: true,
  medicine: { activeIngredient: '', strength: '', dosageFormId: '', storage: '', publicPrice: '', discountPercent: '', registrationNumber: '', needsPrescription: null },
  cosmetic: { shadeName: '', shadeNumber: '', suitableFor: '', periodAfterOpeningMonths: '' },
};

export function fromProduct(p: Product): ProductFormValue {
  return {
    productType: p.productType,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    barcode: p.barcode ?? '',
    brandId: p.brandId ?? '',
    categoryId: p.categoryId ?? '',
    unit: p.unit ?? '',
    packSize: p.packSize ?? '',
    costPrice: p.costPrice ?? '',
    sellingPrice: p.sellingPrice,
    priceBy: p.medicine?.discountPercent ? 'discount' : 'price',
    description: p.description ?? '',
    trackBatches: p.trackBatches ?? true,
    medicine: p.medicine
      ? {
          activeIngredient: p.medicine.activeIngredient ?? '',
          strength: p.medicine.strength ?? '',
          dosageFormId: p.medicine.dosageFormId ?? '',
          storage: p.medicine.storage ?? '',
          publicPrice: p.medicine.publicPrice ?? '',
          discountPercent: p.medicine.discountPercent ?? '',
          registrationNumber: p.medicine.registrationNumber ?? '',
          needsPrescription: p.medicine.needsPrescription,
        }
      : emptyProduct.medicine,
    cosmetic: p.cosmetic
      ? {
          shadeName: p.cosmetic.shadeName ?? '',
          shadeNumber: p.cosmetic.shadeNumber ?? '',
          suitableFor: p.cosmetic.suitableFor ?? '',
          periodAfterOpeningMonths: p.cosmetic.periodAfterOpeningMonths ? String(p.cosmetic.periodAfterOpeningMonths) : '',
        }
      : emptyProduct.cosmetic,
  };
}

// The request body. An empty field is sent as null: not known. The backend checks everything again.
export function toBody(v: ProductFormValue, mode: 'create' | 'edit') {
  const common = {
    nameAr: v.nameAr,
    nameEn: v.nameEn,
    barcode: v.barcode || null,
    brandId: v.brandId || null,
    categoryId: v.categoryId || null,
    unit: v.unit || null,
    packSize: v.packSize || null,
    description: v.description || null,
    trackBatches: v.trackBatches,
  };
  const byDiscount = v.productType === 'medicine' && v.priceBy === 'discount';
  const details =
    v.productType === 'medicine'
      ? {
          medicine: {
            activeIngredient: v.medicine.activeIngredient || null,
            strength: v.medicine.strength || null,
            dosageFormId: v.medicine.dosageFormId || null,
            storage: v.medicine.storage || null,
            publicPrice: v.medicine.publicPrice || null,
            ...(mode === 'create' && byDiscount && { discountPercent: v.medicine.discountPercent }),
            registrationNumber: v.medicine.registrationNumber || null,
            needsPrescription: v.medicine.needsPrescription,
          },
        }
      : {
          cosmetic: {
            shadeName: v.cosmetic.shadeName || null,
            shadeNumber: v.cosmetic.shadeNumber || null,
            suitableFor: v.cosmetic.suitableFor || null,
            periodAfterOpeningMonths: v.cosmetic.periodAfterOpeningMonths ? Number(v.cosmetic.periodAfterOpeningMonths) : null,
          },
        };
  return mode === 'create' ? { productType: v.productType, ...common, costPrice: v.costPrice || null, ...(!byDiscount && { sellingPrice: v.sellingPrice }), ...details } : { ...common, ...details };
}

export function ProductForm({
  value,
  onChange,
  mode,
  error,
  photo,
}: {
  value: ProductFormValue;
  onChange: (v: ProductFormValue) => void;
  mode: 'create' | 'edit';
  error: unknown;
  // Shown first under "More details"
  photo?: ReactNode;
}) {
  const t = useTranslations('products');
  const tErr = useTranslations('errors');
  const name = useName();
  const lists = useLoad(async () => {
    const [b, c, d] = await Promise.all([
      get<{ items: ListItem[] }>('/brands'),
      get<{ items: ListItem[] }>('/categories'),
      get<{ items: ListItem[] }>('/dosage-forms'),
    ]);
    return { brands: b.items, categories: c.items, forms: d.items };
  });
  const top = useRef<HTMLDivElement>(null);
  const err = (k: string) => fieldError(error, k, tErr);
  const set = (patch: Partial<ProductFormValue>) => onChange({ ...value, ...patch });
  const setMed = (patch: Partial<ProductFormValue['medicine']>) => onChange({ ...value, medicine: { ...value.medicine, ...patch } });
  const setCos = (patch: Partial<ProductFormValue['cosmetic']>) => onChange({ ...value, cosmetic: { ...value.cosmetic, ...patch } });

  // The backend refused something: go to that field, also when it is inside "More details"
  useEffect(() => {
    if (!error || !top.current) return;
    const field = top.current.querySelector<HTMLElement>('[aria-invalid="true"]');
    const closed = field?.closest('details');
    if (closed) closed.open = true;
    (field ?? top.current).scrollIntoView({ block: field ? 'center' : 'start' });
    field?.focus({ preventScroll: true });
  }, [error]);

  const categories = (lists.data?.categories ?? []).filter((c) => c.appliesTo === 'both' || c.appliesTo === value.productType);
  const options = (items: ListItem[] | undefined) => (
    <>
      <option value="">{t('choose')}</option>
      {items?.map((x) => (
        <option key={x.id} value={x.id}>
          {name(x)}
        </option>
      ))}
    </>
  );

  return (
    <div ref={top} className="scroll-mt-20 space-y-4">
      <ErrorBox error={error} />
      {mode === 'create' && (
        <div className="flex gap-2">
          {(['medicine', 'cosmetic'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={value.productType === k} className={`btn flex-1 ${value.productType === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => set({ productType: k, categoryId: '' })}>
              {t(k)}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('nameAr')} required dir="rtl" value={value.nameAr} onChange={(e) => set({ nameAr: e.target.value })} error={err('nameAr')} />
        <Field label={t('nameEn')} required dir="ltr" value={value.nameEn} onChange={(e) => set({ nameEn: e.target.value })} error={err('nameEn')} />
        {mode === 'create' && (
          <PriceFields
            label={t('sellingPriceEgp')}
            medicine={value.productType === 'medicine'}
            value={{ by: value.priceBy, sellingPrice: value.sellingPrice, publicPrice: value.medicine.publicPrice, discountPercent: value.medicine.discountPercent }}
            onChange={(p) =>
              onChange({
                ...value,
                priceBy: p.by ?? value.priceBy,
                sellingPrice: p.sellingPrice ?? value.sellingPrice,
                medicine: { ...value.medicine, publicPrice: p.publicPrice ?? value.medicine.publicPrice, discountPercent: p.discountPercent ?? value.medicine.discountPercent },
              })
            }
            error={error}
          />
        )}
      </div>

      <details className="group rounded-2xl border border-[var(--line)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 font-semibold [&::-webkit-details-marker]:hidden">
          <span>
            {t('moreDetails')} <span className="muted text-sm font-normal">({t('optional')})</span>
          </span>
          <span aria-hidden className="text-lg transition-transform group-open:rotate-45">
            +
          </span>
        </summary>
        <div className="space-y-4 border-t border-[var(--line)] p-3">
          {photo}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('barcode')} dir="ltr" inputMode="numeric" value={value.barcode} onChange={(e) => set({ barcode: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault() /* a scanner ends with Enter, and the form is not ready yet */} error={err('barcode')} />
            {mode === 'create' && (
              <Field label={t('costPriceEgp')} dir="ltr" inputMode="decimal" hint={t('costHint')} value={value.costPrice} onChange={(e) => set({ costPrice: e.target.value })} error={err('costPrice')} />
            )}
            <SelectField label={t('brand')} value={value.brandId} onChange={(e) => set({ brandId: e.target.value })} error={err('brandId')}>
              {options(lists.data?.brands)}
            </SelectField>
            <SelectField label={t('category')} value={value.categoryId} onChange={(e) => set({ categoryId: e.target.value })} error={err('categoryId')}>
              {options(categories)}
            </SelectField>
            <Field label={t('unit')} value={value.unit} onChange={(e) => set({ unit: e.target.value })} error={err('unit')} />
            <Field label={t('packSize')} value={value.packSize} onChange={(e) => set({ packSize: e.target.value })} error={err('packSize')} />
            {value.productType === 'medicine' ? (
              <>
                <SelectField label={t('storage')} value={value.medicine.storage} onChange={(e) => setMed({ storage: e.target.value as '' | 'room' | 'fridge' })} error={err('medicine.storage')}>
                  <option value="">{t('notKnown')}</option>
                  <option value="room">{t('room')}</option>
                  <option value="fridge">{t('fridge')}</option>
                </SelectField>
                <Field label={t('activeIngredient')} dir="ltr" value={value.medicine.activeIngredient} onChange={(e) => setMed({ activeIngredient: e.target.value })} error={err('medicine.activeIngredient')} />
                <Field label={t('strength')} dir="ltr" value={value.medicine.strength} onChange={(e) => setMed({ strength: e.target.value })} error={err('medicine.strength')} />
                <SelectField label={t('dosageForm')} value={value.medicine.dosageFormId} onChange={(e) => setMed({ dosageFormId: e.target.value })} error={err('medicine.dosageFormId')}>
                  {options(lists.data?.forms)}
                </SelectField>
                {/* With a discount it is one of the prices, and changes there */}
                {value.priceBy === 'price' && <Field label={t('publicPrice')} dir="ltr" inputMode="decimal" value={value.medicine.publicPrice} onChange={(e) => setMed({ publicPrice: e.target.value })} error={err('medicine.publicPrice')} />}
                <Field label={t('registrationNumber')} dir="ltr" value={value.medicine.registrationNumber} onChange={(e) => setMed({ registrationNumber: e.target.value })} error={err('medicine.registrationNumber')} />
              </>
            ) : (
              <>
                <Field label={t('shadeName')} value={value.cosmetic.shadeName} onChange={(e) => setCos({ shadeName: e.target.value })} error={err('cosmetic.shadeName')} />
                <Field label={t('shadeNumber')} dir="ltr" value={value.cosmetic.shadeNumber} onChange={(e) => setCos({ shadeNumber: e.target.value })} error={err('cosmetic.shadeNumber')} />
                <Field label={t('suitableFor')} value={value.cosmetic.suitableFor} onChange={(e) => setCos({ suitableFor: e.target.value })} error={err('cosmetic.suitableFor')} />
                <Field label={t('periodAfterOpening')} type="number" min={1} max={120} value={value.cosmetic.periodAfterOpeningMonths} onChange={(e) => setCos({ periodAfterOpeningMonths: e.target.value })} error={err('cosmetic.periodAfterOpeningMonths')} />
              </>
            )}
          </div>
          {value.productType === 'medicine' && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!value.medicine.needsPrescription} onChange={(e) => setMed({ needsPrescription: e.target.checked })} />
              {t('needsPrescription')}
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={value.trackBatches} onChange={(e) => set({ trackBatches: e.target.checked })} />
            {t('trackBatches')}
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('description')}</span>
            <textarea className="field min-h-24" value={value.description} onChange={(e) => set({ description: e.target.value })} />
          </label>
        </div>
      </details>
    </div>
  );
}
