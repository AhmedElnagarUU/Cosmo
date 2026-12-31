'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import type { ProductExport } from '@cosmo/shared';
import { downloadExport } from '@/lib/product-sheet';
import { usePages } from '@/lib/use-pages';
import { may, useMe } from '@/lib/me-context';
import { useName, type Offer, type Named } from '@/lib/catalog';
import { Badge, ErrorBox, Loading, PageTitle, Meta, Money } from '@/components/ui';
import { ProductVisual } from '@/components/product-visual';
import { OfferBadge } from '@/components/offer-badge';

interface Row extends Named {
  id: string;
  productType: 'medicine' | 'cosmetic';
  barcode: string | null;
  brand: Named | null;
  packSize: string | null;
  strength: string | null;
  sellingPrice: string;
  keepCold: boolean;
  isActive?: boolean;
  inStock: boolean;
  stock?: { available: number; onHand: number; reserved: number };
  offer: Offer | null;
  thumbUrl: string | null;
}

// Name, labels, stock, price: a table on a wide screen, a card on a phone
const COLUMNS = 'lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,0.9fr)]';

export default function ProductsPage() {
  const t = useTranslations('products');
  const tApp = useTranslations('app');
  const locale = useLocale();
  const name = useName();
  const { me } = useMe();
  const canAdd = may(me, 'products.manage');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [onlyOut, setOnlyOut] = useState(useSearchParams().get('stock') === 'out');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  async function exportProducts(format: 'xlsx' | 'csv') {
    setExporting(true);
    setExportError(null);
    try {
      const data = await get<ProductExport>(`/products/export?q=${encodeURIComponent(search)}&type=${type}&status=${showInactive ? 'all' : 'active'}`);
      await downloadExport(data, format, locale);
    } catch (e) {
      setExportError(e);
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    const id = setTimeout(() => setSearch(q), 300);
    return () => clearTimeout(id);
  }, [q]);

  const { data, error, showMore } = usePages<{ items: Row[] }>(
    '/products',
    `q=${encodeURIComponent(search)}&type=${type}&status=${showInactive ? 'all' : 'active'}${onlyOut ? '&stock=out' : ''}`,
  );

  return (
    <div>
      <PageTitle
        action={
          canAdd && (
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/app/products/import" className="btn btn-secondary">
                {t('import')}
              </Link>
              {may(me, 'stock.manage') && (
                <Link href="/app/stock/opening" className="btn btn-secondary">
                  {t('openingStock')}
                </Link>
              )}
              <span className="flex items-center gap-1">
                <span className="muted text-sm">{t('download')}:</span>
                <button type="button" className="btn btn-secondary" disabled={exporting} onClick={() => void exportProducts('xlsx')}>
                  {t('downloadExcel')}
                </button>
                <button type="button" className="btn btn-secondary" disabled={exporting} onClick={() => void exportProducts('csv')}>
                  {t('downloadCsv')}
                </button>
              </span>
              <Link href="/app/products/new" className="btn btn-primary">
                {t('add')}
              </Link>
            </div>
          )
        }
      >
        {t('title')}
      </PageTitle>
      <div className="mb-4 space-y-2">
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="chips">
            {(['', 'medicine', 'cosmetic'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setType(v)} aria-pressed={type === v} className="chip">
                {v ? t(v) : t('all')}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            {t('showInactive')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyOut} onChange={(e) => setOnlyOut(e.target.checked)} />
            {t('onlyOut')}
          </label>
        </div>
      </div>
      <ErrorBox error={exportError} />
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="rows">
          <div aria-hidden className={`rows-head ${COLUMNS}`}>
            <span>{t('title')}</span>
            <span>{t('type')}</span>
            <span>{t('available')}</span>
            <span className="text-end">{t('sellingPrice')}</span>
          </div>
          {data.items.map((p) => (
            <Link key={p.id} href={`/app/products/${p.id}`} className={`row max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-x-3 max-lg:gap-y-2 ${COLUMNS}`}>
              <div className="flex min-w-0 items-center gap-3 max-lg:col-span-2">
                <ProductVisual type={p.productType} src={p.thumbUrl} alt={name(p)} className="h-14 w-14 rounded-xl lg:h-11 lg:w-11" />
                <div className="min-w-0">
                  <div className="font-semibold">{name(p)}</div>
                  <div className="muted text-sm">
                    <Meta items={[name(p.brand), p.strength, p.packSize]} />
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 max-lg:col-span-2">
                <Badge>{t(p.productType)}</Badge>
                {p.keepCold && <Badge tone="blue">❄ {t('keepCold')}</Badge>}
                <OfferBadge offer={p.offer} />
                {p.isActive === false && <Badge tone="red">{t('inactive')}</Badge>}
              </div>
              {p.stock ? (
                <div className={`text-sm ${p.stock.available > 0 ? '' : 'font-semibold text-red-700'}`}>
                  <span className="lg:hidden">{t('available')}: </span>
                  {p.stock.available}
                </div>
              ) : (
                <div className="text-sm">{p.inStock ? t('inStock') : t('outOfStock')}</div>
              )}
              <div className="text-end font-bold">
                <Money v={p.sellingPrice} />
              </div>
            </Link>
          ))}
        </div>
      )}
      {data?.more && (
        <button type="button" className="btn btn-secondary mt-4 w-full" onClick={showMore}>
          {tApp('showMore')}
        </button>
      )}
    </div>
  );
}
