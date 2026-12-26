'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { platformGet } from '@/lib/platform';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading, Meta, PageTitle } from '@/components/ui';
import { PAGE_SIZE, Pager } from '@/components/platform/pager';
import { FilterNote } from '@/components/platform/filter-note';
import { useSearch } from '@/components/platform/search';

interface Pharmacy {
  id: string;
  businessName: string;
  contactPerson: string | null;
  phone: string;
  address: string | null;
  area: string | null;
  isActive: boolean;
  createdAt: string;
  wholesaler: { id: string; name: string };
}

export default function PharmaciesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromUrl />
    </Suspense>
  );
}

function FromUrl() {
  const wholesalerId = useSearchParams().get('wholesalerId') ?? '';
  return <Pharmacies key={wholesalerId} wholesalerId={wholesalerId} />;
}

function Pharmacies({ wholesalerId }: { wholesalerId: string }) {
  const t = useTranslations('platform');
  const fmt = useDateFormat();
  const { q, setQ, search, page, setPage } = useSearch();
  const { data, error } = useLoad(
    () =>
      platformGet<{ items: Pharmacy[]; total: number }>(
        `/customers?limit=${PAGE_SIZE}&page=${page}&q=${encodeURIComponent(search)}&wholesalerId=${encodeURIComponent(wholesalerId)}`,
      ),
    [search, page],
  );
  const one = useLoad(() => (wholesalerId ? platformGet<{ name: string }>(`/wholesalers/${encodeURIComponent(wholesalerId)}`) : Promise.resolve(null)));

  return (
    <div className="space-y-4">
      <PageTitle>{t('pharmacies')}</PageTitle>
      {wholesalerId && <FilterNote text={t('onlyWholesaler', { name: one.data?.name ?? '…' })} href="/platform/pharmacies" />}
      <input className="field" type="search" aria-label={t('searchPharmacies')} placeholder={t('searchPharmacies')} value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('noPharmacies')}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.items.map((c) => (
            <Card key={c.id} className="min-w-0 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-semibold break-words">{c.businessName}</span>
                {!c.isActive && (
                  <span className="shrink-0">
                    <Badge tone="red">{t('inactive')}</Badge>
                  </span>
                )}
              </div>
              <bdi dir="ltr" className="muted block text-start text-sm rtl:text-right">
                {c.phone}
              </bdi>
              <div className="muted text-sm break-words">
                <Meta items={[c.contactPerson, c.area, c.address]} />
              </div>
              <Link href={`/platform/wholesalers/${c.wholesaler.id}`} className="block text-sm break-words underline">
                {c.wholesaler.name}
              </Link>
              <div className="muted text-xs">{t('since', { date: fmt(c.createdAt) })}</div>
            </Card>
          ))}
        </div>
      )}
      {data && <Pager page={page} total={data.total} onPage={setPage} />}
    </div>
  );
}
