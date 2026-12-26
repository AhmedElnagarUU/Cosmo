'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Card, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { Pager, query, useFormat, type Page } from '@/components/admin/common';

interface Row {
  id: string;
  action: string;
  details: { name?: string; backupCode?: boolean } | null;
  createdAt: string;
  adminName: string | null;
}

export default function AdminActivityPage() {
  const t = useTranslations('admin.activity');
  const f = useFormat();
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad(() => get<Page<Row>>(`/platform/activity?${query({ page })}`), [page]);

  return (
    <div>
      <PageTitle>{t('title')}</PageTitle>
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data?.items.map((a) => (
            <Card key={a.id} className="space-y-1">
              <div>
                <span className="font-semibold">{t.has(`actions.${a.action}`) ? t(`actions.${a.action}`) : a.action}</span>
                {a.details?.name && <span> · {a.details.name}</span>}
                {a.details?.backupCode && <span className="muted"> · {t('backupCode')}</span>}
              </div>
              <div className="muted text-sm">
                {a.adminName ?? t('server')} · {f.dateTime(a.createdAt)}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Pager data={data} onPage={setPage} />
    </div>
  );
}
