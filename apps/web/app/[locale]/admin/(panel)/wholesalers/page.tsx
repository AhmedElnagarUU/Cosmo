'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { Pager, query, useFormat, useSearch, type Page } from '@/components/admin/common';

interface Row {
  id: string;
  name: string;
  loginCode: string;
  isActive: boolean;
  pharmacies: number;
  products: number;
}

export default function WarehousesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromUrl />
    </Suspense>
  );
}

function FromUrl() {
  const status = useSearchParams().get('status') ?? '';
  return <Warehouses key={status} initialStatus={status === 'active' || status === 'stopped' ? status : ''} />;
}

function Warehouses({ initialStatus }: { initialStatus: string }) {
  const t = useTranslations('admin.warehouses');
  const f = useFormat();
  const { q, setQ, search, page, setPage } = useSearch();
  const [status, setStatus] = useState(initialStatus);
  const { data, error, loading } = useLoad(
    () => get<Page<Row>>(`/platform/wholesalers?${query({ page, q: search, status })}`),
    [page, search, status],
  );

  return (
    <div>
      <PageTitle
        action={
          <Link href="/admin/wholesalers/new" className="btn btn-primary">
            {t('add')}
          </Link>
        }
      >
        {t('title')}
      </PageTitle>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select
          className="field"
          aria-label={t('status')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t('all')}</option>
          <option value="active">{t('active')}</option>
          <option value="stopped">{t('stopped')}</option>
        </select>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data?.items.map((w) => (
            <Link key={w.id} href={`/admin/wholesalers/${w.id}`} className="block">
              <Card className="space-y-1 hover:border-teal-500">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{w.name}</span>
                  <Badge tone={w.isActive ? 'green' : 'red'}>{w.isActive ? t('active') : t('stopped')}</Badge>
                </div>
                <div className="muted text-sm">
                  <span dir="ltr">{w.loginCode}</span> · {t('pharmacies')}: {f.number(w.pharmacies)} · {t('products')}: {f.number(w.products)}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <Pager data={data} onPage={setPage} />
    </div>
  );
}
