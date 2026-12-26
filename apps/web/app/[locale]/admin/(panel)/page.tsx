'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Card, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { useFormat } from '@/components/admin/common';

interface Dashboard {
  wholesalers: { total: number; active: number; stopped: number };
  pharmacies: { total: number; active: number; unique: number };
  products: { total: number; active: number };
  suggestions: { total: number; withoutImage: number };
}

export default function AdminDashboardPage() {
  const t = useTranslations('admin.dashboard');
  const f = useFormat();
  const { data, error, loading } = useLoad(() => get<Dashboard>('/platform/dashboard'));

  const tile = (href: string, label: string, value: number, note?: string) => (
    <Link href={href} className="block">
      <Card className="h-full space-y-1 hover:border-teal-500">
        <div className="muted text-sm">{label}</div>
        <div className="text-2xl font-bold">{f.number(value)}</div>
        {note && <div className="muted text-xs">{note}</div>}
      </Card>
    </Link>
  );
  const section = 'grid grid-cols-2 gap-3 md:grid-cols-3';

  return (
    <div>
      <PageTitle>{t('title')}</PageTitle>
      <ErrorBox error={error} />
      {loading && !data && <Loading />}
      {data && (
        <div className="space-y-3">
          <div className={section}>
            {tile('/admin/wholesalers', t('warehouses'), data.wholesalers.total)}
            {tile('/admin/wholesalers?status=active', t('activeWarehouses'), data.wholesalers.active)}
            {tile('/admin/wholesalers?status=stopped', t('stoppedWarehouses'), data.wholesalers.stopped)}
          </div>
          <div className={section}>
            {tile('/admin/pharmacies', t('accounts'), data.pharmacies.total)}
            {tile('/admin/pharmacies', t('realPharmacies'), data.pharmacies.unique, t('realPharmaciesNote'))}
          </div>
          <div className={section}>
            {tile('/admin/products', t('products'), data.products.total)}
            {tile('/admin/suggestions', t('suggestions'), data.suggestions.total)}
            {tile('/admin/suggestions?image=missing', t('withoutImage'), data.suggestions.withoutImage)}
          </div>
        </div>
      )}
    </div>
  );
}
