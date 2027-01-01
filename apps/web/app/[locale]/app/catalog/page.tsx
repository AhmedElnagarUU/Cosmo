'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMe } from '@/lib/me-context';
import { useCart } from '@/lib/cart';
import { ShortageLink } from '@/components/shortage-link';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { ProductCard, type CatalogRow } from '@/components/product-card';

const TYPES = ['', 'medicine', 'cosmetic'] as const;

// CUS-03, CUS-04: customers see "in stock" or "out of stock", never quantities (C-56).
// The home screen opens this page with ?q= or ?type= already chosen.
export default function CatalogPage() {
  const t = useTranslations('catalog');
  const tP = useTranslations('products');
  const { me } = useMe();
  const { cart, add, setQuantity } = useCart(me.userId);
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [search, setSearch] = useState(q);
  const [type, setType] = useState<(typeof TYPES)[number]>(TYPES.find((x) => x === params.get('type')) ?? '');
  useEffect(() => {
    const id = setTimeout(() => setSearch(q), 300);
    return () => clearTimeout(id);
  }, [q]);
  const { data, error, loading } = useLoad(
    () => get<{ items: CatalogRow[] }>(`/products?limit=100&q=${encodeURIComponent(search)}&type=${type}`),
    [search, type],
  );

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      {!me.openStatus.open && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t('closedNote')}</p>}
      <input className="field !rounded-full" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <ShortageLink />
      <div className="chips">
        {TYPES.map((v) => (
          <button key={v} type="button" className="chip" aria-pressed={type === v} onClick={() => setType(v)}>
            {v ? tP(v) : tP('all')}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
          {data?.items.map((p) => (
            <ProductCard key={p.id} product={p} inCart={cart.lines.find((l) => l.productId === p.id)?.quantity ?? 0} onAdd={() => add(p)} onQuantity={(n) => setQuantity(p.id, n)} />
          ))}
        </div>
      )}
    </div>
  );
}
