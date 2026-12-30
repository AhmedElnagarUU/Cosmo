'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { OrderList, type OrderRow } from '@/components/order-card';

// STK-03: new orders, oldest first. Customers see their own orders (CUS-09).
export default function OrdersPage() {
  const t = useTranslations('orders');
  const tPrep = useTranslations('prepare');
  const { me } = useMe();
  const staff = me.userType === 'employee';
  const tabs = staff
    ? ([
        ['placed', 'placed', 'oldest', t('tabPlaced')],
        ['waiting', 'waiting_for_customer', 'oldest', t('tabWaiting')],
        ['prepare', 'accepted,preparing', 'oldest', tPrep('tabPrepare')],
        ['ready', 'ready', 'oldest', tPrep('tabReady')],
        ['all', '', 'newest', t('tabAll')],
      ] as const)
    : null;
  // Someone who only prepares starts at the orders to prepare
  const [tab, setTab] = useState(may(me, 'orders.prepare') && !may(me, 'orders.decide') ? 2 : 0);
  const query = tabs ? `status=${tabs[tab]![1]}&sort=${tabs[tab]![2]}` : '';
  const { data, error, loading } = useLoad(() => get<{ items: OrderRow[] }>(`/orders?limit=100&${query}`), [query]);

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      {tabs && (
        <div className="chips">
          {tabs.map((x, i) => (
            <button key={x[0]} type="button" aria-pressed={tab === i} className="chip" onClick={() => setTab(i)}>
              {x[3]}
            </button>
          ))}
        </div>
      )}
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <OrderList orders={data?.items ?? []} staff={staff} />
      )}
    </div>
  );
}
