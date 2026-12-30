'use client';

import { useTranslations } from 'next-intl';
import { Badge } from './ui';

// Peach waits for an answer, blue is on its way, green is finished, red went wrong
const tones: Record<string, 'gray' | 'green' | 'red' | 'accent' | 'blue'> = {
  placed: 'accent',
  waiting_for_customer: 'accent',
  accepted: 'blue',
  preparing: 'blue',
  ready: 'blue',
  out_for_delivery: 'blue',
  delivered: 'green',
  rejected: 'red',
  cancelled: 'red',
  delivery_failed: 'red',
};

export function OrderStatusBadge({ status, staff }: { status: string; staff?: boolean }) {
  const t = useTranslations('orderStatus');
  const tStaff = useTranslations('staffStatus');
  return <Badge tone={tones[status] ?? 'gray'}>{staff && status === 'waiting_for_customer' ? tStaff('waiting_for_customer') : t(status)}</Badge>;
}
