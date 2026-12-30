'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { platformGet } from '@/lib/platform';
import { useName, type Named } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading, Meta, PageTitle } from '@/components/ui';
import { ProductVisual } from '@/components/product-visual';
import { PAGE_SIZE, Pager } from '@/components/platform/pager';
import { FilterNote } from '@/components/platform/filter-note';
import { useSearch } from '@/components/platform/search';

interface Row extends Named {
  id: string;
  productType: 'medicine' | 'cosmetic';
  barcode: string | null;
  packSize: string | null;
  isActive: boolean;
  thumbUrl: string | null;
  wholesaler: { id: string; name: string };
}

export default function PlatformProductsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromUrl />
    </Suspense>
  );
}

function FromUrl() {
  const params = useSearchParams();
  const wholesalerId = params.get('wholesalerId') ?? '';
  const suggestionId = params.get('suggestionId') ?? '';
  return <Products key={`${wholesalerId}/${suggestionId}`} wholesalerId={wholesalerId} suggestionId={suggestionId} />;
}

// To look at only, and without prices. Each wholesaler manages its own products.
function Products({ wholesalerId, suggestionId }: { wholesalerId: string; suggestionId: string }) {
  const t = useTranslations('platform');
  const name = useName();
  const { q, setQ, search, page, setPage } = useSearch();
  const { data, error } = useLoad(
    () =>
      platformGet<{ items: Row[]; total: number }>(
        `/products?limit=${PAGE_SIZE}&page=${page}&q=${encodeURIComponent(search)}&wholesalerId=${encodeURIComponent(wholesalerId)}&suggestionId=${encodeURIComponent(suggestionId)}`,
      ),
    [search, page],
  );
  const one = useLoad(() => (wholesalerId ? platformGet<{ name: string }>(`/wholesalers/${encodeURIComponent(wholesalerId)}`) : Promise.resolve(null)));

  return (
    <div className="space-y-4">
      <PageTitle>{t('products')}</PageTitle>
      {wholesalerId && <FilterNote text={t('onlyWholesaler', { name: one.data?.name ?? '…' })} href="/platform/products" />}
      {suggestionId && <FilterNote text={t('onlySuggestion')} href="/platform/products" />}
      <input className="field" type="search" aria-label={t('searchProducts')} placeholder={t('searchProducts')} value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('noProducts')}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.items.map((p) => (
            <Card key={p.id} className="flex min-w-0 items-start gap-3">
              <ProductVisual type={p.productType} src={p.thumbUrl} alt={name(p)} className="h-16 w-16 rounded-2xl" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-semibold break-words">{name(p)}</span>
                  {!p.isActive && (
                    <span className="shrink-0">
                      <Badge tone="red">{t('hidden')}</Badge>
                    </span>
                  )}
                </div>
                <div className="muted text-sm break-all">
                  <Meta items={[p.packSize, p.barcode]} />
                </div>
                <Link href={`/platform/wholesalers/${p.wholesaler.id}`} className="block text-sm break-words underline">
                  {p.wholesaler.name}
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
      {data && <Pager page={page} total={data.total} onPage={setPage} />}
    </div>
  );
}
