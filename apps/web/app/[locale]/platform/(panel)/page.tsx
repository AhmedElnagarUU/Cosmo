'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { WHOLESALER_FILTERS, type WholesalerFilter } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { platformGet, type Summary, type Wholesaler } from '@/lib/platform';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading } from '@/components/ui';
import { Icon } from '@/components/icon';
import { Totals } from '@/components/platform/totals';
import { PAGE_SIZE, Pager } from '@/components/platform/pager';

export default function WholesalersPage() {
  const t = useTranslations('platform');
  const fmt = useDateFormat();
  const [q, setQ] = useState('');
  // Search, filter, and page change together, so a new search never asks for page 3
  const [query, setQuery] = useState<{ q: string; status: WholesalerFilter; page: number }>({ q: '', status: 'all', page: 1 });
  const [all, setAll] = useState<number | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setQuery((x) => (x.q === q ? x : { ...x, q, page: 1 })), 300);
    return () => clearTimeout(id);
  }, [q]);

  const summary = useLoad(() => platformGet<Summary>('/summary'));
  const s = summary.data;

  const { data, error } = useLoad(async () => {
    const r = await platformGet<{ items: Wholesaler[]; total: number }>(
      `/wholesalers?limit=${PAGE_SIZE}&page=${query.page}&status=${query.status}&q=${encodeURIComponent(query.q)}`,
    );
    if (!query.q && query.status === 'all') setAll(r.total);
    return r;
  }, [query]);

  return (
    <div className="space-y-4">
      <div className="hero flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{t('wholesalers')}</h1>
          <p className="text-sm opacity-90">{all === null ? ' ' : t('count', { n: all })}</p>
        </div>
        <Link href="/platform/new" className="btn btn-accent">
          <Icon name="plus" size={20} />
          {t('add')}
        </Link>
      </div>
      <ErrorBox error={summary.error} />
      {s && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Tile label={t('activeWholesalers')} value={s.active} />
          <Tile label={t('stoppedWholesalers')} value={s.stopped} />
          <Tile label={t('pharmacies')} value={s.customers} note={t('uniquePhones', { n: s.uniqueCustomers })} href="/platform/pharmacies" />
          <Tile label={t('products')} value={s.products} href="/platform/products" />
          <Tile label={t('suggestions')} value={s.suggestions} note={t('noPhotoCount', { n: s.suggestionsWithoutImage })} href="/platform/suggestions" />
        </div>
      )}
      <input className="field" type="search" aria-label={t('search')} placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        {WHOLESALER_FILTERS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={query.status === s} onClick={() => setQuery((x) => ({ ...x, status: s, page: 1 }))}>
            {t(s)}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{all === 0 ? t('none') : t('noMatch')}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.items.map((w) => (
            <Link key={w.id} href={`/platform/wholesalers/${w.id}`} className="block min-w-0">
              <Card className="h-full space-y-3 hover:border-brand">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold break-words">{w.name}</div>
                    <bdi dir="ltr" className="muted text-sm break-all">
                      {w.loginCode}
                    </bdi>
                  </div>
                  <span className="shrink-0">
                    <Badge tone={w.isActive ? 'green' : 'red'}>{w.isActive ? t('active') : t('stopped')}</Badge>
                  </span>
                </div>
                <Totals totals={w.totals} />
                <div className="muted text-xs">
                  {t('lastActivity')}: <bdi>{w.totals.lastActivityAt ? fmt(w.totals.lastActivityAt, true) : t('never')}</bdi>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      {data && <Pager page={query.page} total={data.total} onPage={(page) => setQuery((x) => ({ ...x, page }))} />}
      <p className="muted text-center text-xs">{t('privacy')}</p>
    </div>
  );
}

function Tile({ label, value, note, href }: { label: string; value: number; note?: string; href?: string }) {
  const card = (
    <Card className={`h-full ${href ? 'hover:border-brand' : ''}`}>
      <div className="muted text-xs">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
      {note && <div className="muted text-xs">{note}</div>}
    </Card>
  );
  return href ? (
    <Link href={href} className="block min-w-0">
      {card}
    </Link>
  ) : (
    card
  );
}
