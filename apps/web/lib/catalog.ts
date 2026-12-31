'use client';

import { useLocale } from 'next-intl';

export interface Named {
  nameAr: string;
  nameEn: string;
}
export interface ListItem extends Named {
  id: string;
  isActive: boolean;
  appliesTo?: 'medicine' | 'cosmetic' | 'both';
}
export interface Offer {
  id: string;
  offerType: 'discount' | 'bonus';
  discountPercent: string | null;
  buyQuantity: number | null;
  freeQuantity: number | null;
  startsOn: string | null;
  endsOn: string | null;
  isActive?: boolean;
  isCurrent?: boolean;
}
export interface Product extends Named {
  id: string;
  productType: 'medicine' | 'cosmetic';
  barcode: string | null;
  // null: not filled, so not known (C-66)
  brandId: string | null;
  categoryId: string | null;
  brand: Named | null;
  category: Named | null;
  unit: string | null;
  packSize: string | null;
  sellingPrice: string;
  costPrice?: string | null;
  description: string | null;
  trackBatches?: boolean;
  isActive?: boolean;
  keepCold: boolean;
  imageUrl: string | null;
  thumbUrl: string | null;
  medicine: null | {
    activeIngredient: string | null;
    strength: string | null;
    dosageFormId: string | null;
    dosageForm: Named | null;
    storage: 'room' | 'fridge' | null;
    publicPrice: string | null;
    discountPercent: string | null;
    registrationNumber?: string | null;
    needsPrescription: boolean | null;
  };
  cosmetic: null | { shadeName: string | null; shadeNumber: string | null; suitableFor: string | null; periodAfterOpeningMonths: number | null };
  inStock: boolean;
  stock?: { onHand: number; reserved: number; held: number; available: number };
  offer: Offer | null;
  offers?: Offer[];
}

// The name in the current language
export function useName() {
  const locale = useLocale();
  return (x: Named | null | undefined) => (x ? (locale === 'ar' ? x.nameAr : x.nameEn) : '');
}

export function useDateFormat() {
  const locale = useLocale();
  return (iso: string, withTime = false) =>
    new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', withTime ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'medium' });
}
