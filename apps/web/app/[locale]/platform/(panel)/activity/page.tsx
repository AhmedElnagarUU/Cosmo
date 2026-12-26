'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { platformGet } from '@/lib/platform';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Card, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { PAGE_SIZE, Pager } from '@/components/platform/pager';

interface Entry {
  id: string;
  action: string;
  at: string;
  by: string | null;
  wholesaler: { id: string; name: string } | null;
  details: { owner?: string; email?: string; name?: string };
}

export default function PlatformActivityPage() {
  const t = useTranslations('platform');
  const fmt = useDateFormat();
  const [page, setPage] = useState(1);
  const { data, error } = useLoad(() => platformGet<{ items: Entry[]; total: number }>(`/activity?limit=${PAGE_SIZE}&page=${page}`), [page]);

  return (
    <div>
      <PageTitle>{t('log')}</PageTitle>
      <p className="muted mb-4 text-sm">{t('logHelp')}</p>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('logNone')}</p>
      ) : (
        <Card>
          <ul className="divide-y divide-[var(--line)] text-sm">
            {data.items.map((a) => (
              <li key={a.id} className="space-y-0.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="font-medium">{t.has(`action.${a.action}`) ? t(`action.${a.action}`) : a.action}</span>
                  <bdi className="muted text-xs">{fmt(a.at, true)}</bdi>
                </div>
                {a.wholesaler && (
                  <Link href={`/platform/wholesalers/${a.wholesaler.id}`} className="block break-words underline">
                    {a.wholesaler.name}
                  </Link>
                )}
                {a.details.owner && <div className="break-words">{t('forOwner', { name: a.details.owner })}</div>}
                {a.details.name && (
                  <div className="break-words">
                    <bdi>{a.details.name}</bdi>
                  </div>
                )}
                {a.details.email && (
                  <bdi dir="ltr" className="block break-all text-start">
                    {a.details.email}
                  </bdi>
                )}
                <div className="muted">{a.by ?? t('server')}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {data && <Pager page={page} total={data.total} onPage={setPage} />}
    </div>
  );
}
