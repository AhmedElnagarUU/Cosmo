'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useDateFormat } from '@/lib/catalog';
import { Badge, Meta, Money } from './ui';
import { Icon } from './icon';
import { OrderStatusBadge } from './order-status';

export interface OrderRow {
  id: string;
  orderNumber: string;
  status: string;
  total: string;
  paymentChoice: 'on_arrival' | 'credit';
  placedAt: string;
  placedWhileClosed: boolean;
  customerName: string;
  lines: number;
  reportedToOwner?: boolean;
  hasProblem?: boolean;
}

const COLUMNS = 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)_1.25rem]';

// Orders as cards on a phone and as one table on a wide screen. Every row opens its order.
export function OrderList({ orders, staff }: { orders: OrderRow[]; staff: boolean }) {
  const t = useTranslations('orders');
  return (
    <div className="rows">
      <div aria-hidden className={`rows-head ${COLUMNS}`}>
        <span>{staff ? t('customer') : t('title')}</span>
        <span>{t('placedAt')}</span>
        <span>{t('status')}</span>
        <span className="text-end">{t('total')}</span>
        <span />
      </div>
      {orders.map((o) => (
        <OrderLine key={o.id} order={o} staff={staff} />
      ))}
    </div>
  );
}

function OrderLine({ order: o, staff }: { order: OrderRow; staff: boolean }) {
  const t = useTranslations('orders');
  const fmt = useDateFormat();
  return (
    <Link href={`/app/orders/${o.id}`} className={`row max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_minmax(0,auto)] max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-2 ${COLUMNS}`}>
      <div className="min-w-0">
        <div className="font-semibold">{staff ? o.customerName : <bdi dir="ltr">{o.orderNumber}</bdi>}</div>
        <div className="muted text-sm [&_bdi]:whitespace-nowrap">
          <Meta items={[staff && o.orderNumber, t('lines', { n: o.lines })]} />
        </div>
      </div>
      <div className="muted text-sm max-lg:order-1">{fmt(o.placedAt, true)}</div>
      <div className="flex flex-wrap gap-1 max-lg:justify-end">
        <OrderStatusBadge status={o.status} staff={staff} />
        {o.paymentChoice === 'credit' && <Badge>{t('credit')}</Badge>}
        {staff && o.placedWhileClosed && <Badge>{t('closed')}</Badge>}
        {o.hasProblem && <Badge tone="red">⚠ {t('problem')}</Badge>}
        {o.reportedToOwner && <Badge tone="red">{t('waitingLong')}</Badge>}
      </div>
      <div className="text-end font-bold max-lg:order-1">
        <Money v={o.total} />
      </div>
      <Icon name="chevron" size={16} className="muted rotate-180 max-lg:hidden" />
    </Link>
  );
}
