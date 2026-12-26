'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useDateFormat } from '@/lib/catalog';
import { Badge, Card, Meta, Money } from './ui';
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
}

export function OrderCard({ order: o, staff }: { order: OrderRow; staff: boolean }) {
  const t = useTranslations('orders');
  const fmt = useDateFormat();
  return (
    <Link href={`/app/orders/${o.id}`} className="block">
      <Card className="space-y-1 hover:border-brand">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{staff ? o.customerName : <span dir="ltr">{o.orderNumber}</span>}</span>
          <OrderStatusBadge status={o.status} staff={staff} />
        </div>
        <div className="muted text-sm">
          <Meta items={[staff && o.orderNumber, t('lines', { n: o.lines }), fmt(o.placedAt, true)]} />
        </div>
        <div className="flex items-end justify-between gap-2">
          <div className="space-y-1">
            <div className="font-bold">
              <Money v={o.total} />
            </div>
            <div className="flex flex-wrap gap-1">
              {o.paymentChoice === 'credit' && <Badge>{t('credit')}</Badge>}
              {staff && o.placedWhileClosed && <Badge>{t('closed')}</Badge>}
              {o.reportedToOwner && <Badge tone="red">{t('waitingLong')}</Badge>}
            </div>
          </div>
          <span className="btn-round btn-primary !h-8 !w-8">
            <Icon name="arrow" size={16} />
          </span>
        </div>
      </Card>
    </Link>
  );
}
