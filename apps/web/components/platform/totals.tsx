'use client';

import { useTranslations } from 'next-intl';
import type { Wholesaler } from '@/lib/platform';

// Counts of one wholesaler. Never names or money (C-99).
export function Totals({ totals }: { totals: Wholesaler['totals'] }) {
  const t = useTranslations('platform');
  return (
    <dl className="grid grid-cols-3 gap-2 text-center">
      {(
        [
          ['customers', totals.customers],
          ['employees', totals.employees],
          ['orders', totals.ordersThisMonth],
        ] as const
      ).map(([key, n]) => (
        <div key={key} className="flex min-w-0 flex-col-reverse justify-end rounded-2xl bg-[var(--soft-blue)] px-1 py-2">
          <dt className="text-xs">{t(key)}</dt>
          <dd className="text-lg font-bold">{n}</dd>
        </div>
      ))}
    </dl>
  );
}
