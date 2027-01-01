'use client';

import { useTranslations } from 'next-intl';
import { useName, type Named, type Offer } from '@/lib/catalog';
import { Badge, Meta, Money } from './ui';
import { Icon } from './icon';
import { NearExpiry } from './near-expiry';
import { OfferBadge } from './offer-badge';
import { ProductVisual } from './product-visual';
import { QuantityStepper } from './quantity-stepper';

export interface CatalogRow extends Named {
  id: string;
  productType: 'medicine' | 'cosmetic';
  brand: Named | null;
  packSize: string | null;
  strength: string | null;
  sellingPrice: string;
  publicPrice: string | null;
  discountPercent: string | null;
  keepCold: boolean;
  inStock: boolean;
  offer: Offer | null;
  nearestExpiry: string | null;
  thumbUrl: string | null;
}

// One product in the customer's catalog. The round button adds it to the cart, then its quantity can be changed here.
export function ProductCard({ product: p, inCart, onAdd, onQuantity }: { product: CatalogRow; inCart: number; onAdd: () => void; onQuantity: (n: number) => void }) {
  const t = useTranslations('catalog');
  const tP = useTranslations('products');
  const name = useName();
  return (
    <div className="card flex flex-col overflow-hidden">
      <ProductVisual type={p.productType} src={p.thumbUrl} alt={name(p)} size={52} className="h-24" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <div className="text-sm font-semibold leading-snug">{name(p)}</div>
        <div className="muted text-xs">
          <Meta items={[name(p.brand), p.strength, p.packSize]} />
        </div>
        {p.publicPrice && <div className="muted text-xs">{t('publicPrice', { price: p.publicPrice })}{p.discountPercent && <> · {t('discount', { n: Number(p.discountPercent) })}</>}</div>}
        <div className="flex flex-wrap gap-1">
          <OfferBadge offer={p.offer} />
          {p.keepCold && <Badge tone="blue">❄ {tP('keepCold')}</Badge>}
          <NearExpiry date={p.nearestExpiry} />
        </div>
        <div className="mt-auto flex items-center justify-between gap-1 pt-1">
          <span className="text-sm font-bold">
            <Money v={p.sellingPrice} />
          </span>
          {!p.inStock ? (
            <Badge tone="red">{t('outOfStock')}</Badge>
          ) : (
            inCart === 0 && (
              <button type="button" className="btn-round btn-primary" aria-label={`${t('add')}: ${name(p)}`} onClick={onAdd}>
                <Icon name="plus" size={20} />
              </button>
            )
          )}
        </div>
        {inCart > 0 && <QuantityStepper value={inCart} min={0} label={name(p)} onChange={onQuantity} />}
      </div>
    </div>
  );
}
