'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading } from '@/components/ui';
import { Pager, WarehouseSelect, query, useFormat, useSearch, type Page } from './common';

interface Row {
  id: string;
  businessName: string;
  contactPerson: string | null;
  phone: string;
  address: string | null;
  area: string | null;
  isActive: boolean;
  createdAt: string;
  wholesalerId: string;
  wholesalerName: string;
}

// Pharmacies of every warehouse, or of one when wholesalerId is given
export function PharmacyList({ wholesalerId }: { wholesalerId?: string }) {
  const t = useTranslations('admin.pharmacies');
  const f = useFormat();
  const { q, setQ, search, page, setPage } = useSearch();
  const [chosen, setChosen] = useState('');
  const warehouse = wholesalerId ?? chosen;
  const { data, error, loading } = useLoad(
    () => get<Page<Row>>(`/platform/pharmacies?${query({ page, q: search, wholesalerId: warehouse })}`),
    [page, search, warehouse],
  );

  return (
    <div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        {!wholesalerId && (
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
          {data?.items.map((c) => (
            <Card key={c.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{c.businessName}</span>
                {!c.isActive && <Badge tone="red">{t('inactive')}</Badge>}
              </div>
              <div className="muted text-sm">
                <span dir="ltr">{c.phone}</span>
                {[c.contactPerson, c.address, c.area].filter(Boolean).map((v, i) => (
                  <span key={i}> · {v}</span>
                ))}
              </div>
              <div className="muted text-sm">
                {!wholesalerId && (
                  <>
                    <Link href={`/admin/wholesalers/${c.wholesalerId}`} className="underline">
                      {c.wholesalerName}
                    </Link>{' '}
                    ·{' '}
                  </>
                )}
                {t('added')}: {f.date(c.createdAt)}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Pager data={data} onPage={setPage} />
    </div>
  );
}
