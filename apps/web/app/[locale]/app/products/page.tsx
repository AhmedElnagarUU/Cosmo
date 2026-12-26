'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import type { ProductExport } from '@cosmo/shared';
import { downloadExport } from '@/lib/product-sheet';
import { useLoad } from '@/lib/use-load';
import { hasAnyRole, useMe } from '@/lib/me-context';
import { useName, type Offer, type Named } from '@/lib/catalog';
import { Badge, Card, ErrorBox, Loading, PageTitle, Meta, Money } from '@/components/ui';
import { ProductVisual } from '@/components/product-visual';
import { OfferBadge } from '@/components/offer-badge';

interface Row extends Named {
  id: string;
  productType: 'medicine' | 'cosmetic';
  barcode: string | null;
  brand: Named;
  packSize: string;
  strength: string | null;
  sellingPrice: string;
  keepCold: boolean;
  isActive?: boolean;
  inStock: boolean;
  stock?: { available: number; onHand: number; reserved: number };
  offer: Offer | null;
  thumbUrl: string | null;
}

export default function ProductsPage() {
  const t = useTranslations('products');
  const locale = useLocale();
  const name = useName();
  const { me } = useMe();
  const canAdd = hasAnyRole(me, 'stock_manager');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [showInactive, setShowInactive] = useState(false);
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

  const { data, error, loading } = useLoad(
    () => get<{ items: Row[]; total: number }>(`/products?limit=100&q=${encodeURIComponent(search)}&type=${type}&status=${showInactive ? 'all' : 'active'}`),
    [search, type, showInactive],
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
        <div className="flex flex-wrap items-center gap-2">
          {(['', 'medicine', 'cosmetic'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setType(v)} aria-pressed={type === v} className="chip">
              {v ? t(v) : t('all')}
            </button>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            {t('showInactive')}
          </label>
        </div>
      </div>
      <ErrorBox error={exportError} />
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data?.items.map((p) => (
            <Link key={p.id} href={`/app/products/${p.id}`} className="block">
              <Card className="space-y-1 hover:border-brand">
                <div className="flex items-start gap-3">
                  <ProductVisual type={p.productType} src={p.thumbUrl} alt={name(p)} className="h-14 w-14 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{name(p)}</div>
                    <div className="muted text-sm">
                      <Meta items={[name(p.brand), p.strength, p.packSize]} />
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="font-bold">
                      <Money v={p.sellingPrice} />
                    </div>
                    {p.stock ? (
                      <div className={`text-sm ${p.stock.available > 0 ? '' : 'text-red-700'}`}>
                        {t('available')}: {p.stock.available}
                      </div>
                    ) : (
                      <div className="text-sm">{p.inStock ? t('inStock') : t('outOfStock')}</div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge>{t(p.productType)}</Badge>
                  {p.keepCold && <Badge tone="accent">❄ {t('keepCold')}</Badge>}
                  <OfferBadge offer={p.offer} />
                  {p.isActive === false && <Badge tone="red">{t('inactive')}</Badge>}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
