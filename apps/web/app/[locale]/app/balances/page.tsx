'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { Card, ErrorBox, Loading, PageTitle, Money } from '@/components/ui';

// Customer balances, with overdue amounts shown separately (C-33)
export default function BalancesPage() {
  const t = useTranslations('billing');
  const { me } = useMe();
  const canOpen = may(me, 'customers.view');
  const { data, error } = useLoad(() => get<{ items: Array<{ id: string; businessName: string; balance: string; overdue: string }> }>('/customer-balances'));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <PageTitle>{t('balances')}</PageTitle>
      {data.items.length === 0 && <p className="muted py-6 text-center">{t('none')}</p>}
      {data.items.map((c) => {
        const card = (
          <Card className={`flex flex-wrap items-center justify-between gap-2 ${canOpen ? 'hover:border-brand' : ''}`}>
            <span className="font-semibold">{c.businessName}</span>
            <span className="text-end">
              <b><Money v={c.balance} /></b>
              {c.overdue !== '0.00' && (
                <span className="block text-sm text-red-700">
                  {t('overdueAmount')}: <span><Money v={c.overdue} /></span>
                </span>
              )}
            </span>
          </Card>
        );
        return canOpen ? (
          <Link key={c.id} href={`/app/statement?customerId=${c.id}`} className="block">
            {card}
          </Link>
        ) : (
          <div key={c.id}>{card}</div>
        );
      })}
    </div>
  );
}
