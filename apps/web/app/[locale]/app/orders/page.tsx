'use client';

import { useTranslations } from 'next-intl';
import { CURRENT_STATUSES } from '@cosmo/shared';
import { usePages } from '@/lib/use-pages';
import { useTab } from '@/lib/use-tab';
import { may, useMe } from '@/lib/me-context';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { OrderList, type OrderRow } from '@/components/order-card';

// STK-03: new orders, oldest first. Customers see their own orders (CUS-09).
export default function OrdersPage() {
  const t = useTranslations('orders');
  const tApp = useTranslations('app');
  const tPrep = useTranslations('prepare');
  const { me } = useMe();
  const staff = me.userType === 'employee';
  const lists: Record<string, { query: string; label: string }> = staff
    ? {
        problem: { query: 'problem=1&sort=oldest', label: t('problem') },
        late: { query: 'late=1&sort=oldest', label: t('waitingLong') },
        placed: { query: 'status=placed&sort=oldest', label: t('tabPlaced') },
        waiting: { query: 'status=waiting_for_customer&sort=oldest', label: t('tabWaiting') },
        prepare: { query: 'status=accepted,preparing&sort=oldest', label: tPrep('tabPrepare') },
        ready: { query: 'status=ready&sort=oldest', label: tPrep('tabReady') },
        all: { query: '', label: t('tabAll') },
      }
    : { now: { query: `status=${CURRENT_STATUSES.join()}`, label: t('tabNow') }, all: { query: '', label: t('tabAll') } };
  // Someone who only prepares starts at the orders to prepare
  const [tab, setTab] = useTab(Object.keys(lists), !staff ? 'all' : may(me, 'orders.prepare') && !may(me, 'orders.decide') ? 'prepare' : 'placed');
  const { data, error, showMore } = usePages<{ items: OrderRow[] }>('/orders', lists[tab]!.query);
  // The problems are opened from the home page. They are not two more choices every day.
  const shown = Object.keys(lists).filter((x) => !['problem', 'late'].includes(x) || tab === x);

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <div className="chips">
        {shown.map((x) => (
          <button key={x} type="button" aria-pressed={tab === x} className="chip" onClick={() => setTab(x)}>
            {lists[x]!.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <OrderList orders={data.items} staff={staff} />
      )}
      {data?.more && (
        <button type="button" className="btn btn-secondary w-full" onClick={showMore}>
          {tApp('showMore')}
        </button>
      )}
    </div>
  );
}
