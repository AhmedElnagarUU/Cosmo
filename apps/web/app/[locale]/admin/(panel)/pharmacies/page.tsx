'use client';

import { useTranslations } from 'next-intl';
import { PageTitle } from '@/components/ui';
import { PharmacyList } from '@/components/admin/pharmacy-list';

export default function AdminPharmaciesPage() {
  const t = useTranslations('admin.pharmacies');
  return (
    <div>
      <PageTitle>{t('title')}</PageTitle>
      <PharmacyList />
    </div>
  );
}
