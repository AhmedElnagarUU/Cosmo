'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading } from '@/components/ui';
import { ProductImage } from '@/components/product-image';
import { Pager, WarehouseSelect, query, useFormat, useSearch, type Page } from './common';

interface Row {
  id: string;
  nameAr: string;
  nameEn: string;
  barcode: string | null;
  sellingPrice: string | number;
  isActive: boolean;
  image: { large: string; small: string } | null;
  wholesalerId: string;
  wholesalerName: string;
}

// Products to look at only. fixedWholesaler hides the warehouse filter.
export function ProductList({
  fixedWholesaler,
  initialWholesaler = '',
  suggestionId,
}: {
  fixedWholesaler?: string;
  initialWholesaler?: string;
  suggestionId?: string;
}) {
  const t = useTranslations('admin.products');
  const locale = useLocale();
  const f = useFormat();
  const { q, setQ, search, page, setPage } = useSearch();
  const [chosen, setChosen] = useState(initialWholesaler);
  const warehouse = fixedWholesaler ?? chosen;
  const { data, error, loading } = useLoad(
    () => get<Page<Row>>(`/platform/products?${query({ page, q: search, wholesalerId: warehouse, suggestionId })}`),
    [page, search, warehouse, suggestionId],
  );

  return (
    <div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        {!fixedWholesaler && (
          <WarehouseSelect
            value={chosen}
            onChange={(id) => {
              setChosen(id);
              setPage(1);
            }}
          />
        )}
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data?.items.map((p) => {
            const name = locale === 'ar' ? p.nameAr : p.nameEn;
            return (
              <Card key={p.id} className="flex items-center gap-3">
                <ProductImage image={p.image} alt={name} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{name}</span>
                    {!p.isActive && <Badge tone="red">{t('inactive')}</Badge>}
                  </div>
                  {!fixedWholesaler && (
                    <Link href={`/admin/wholesalers/${p.wholesalerId}`} className="muted block text-sm underline">
                      {p.wholesalerName}
                    </Link>
                  )}
                  <div className="text-sm">
                    {f.money(p.sellingPrice)}
                    {p.barcode && (
                      <span className="muted" dir="ltr">
                        {' '}
                        · {p.barcode}
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Pager data={data} onPage={setPage} />
    </div>
  );
}
