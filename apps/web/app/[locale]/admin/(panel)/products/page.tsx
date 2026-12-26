'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Loading, PageTitle } from '@/components/ui';
import { ProductList } from '@/components/admin/product-list';

export default function AdminProductsPage() {
  const t = useTranslations('admin.products');
  return (
    <div>
      <PageTitle>{t('title')}</PageTitle>
      <Suspense fallback={<Loading />}>
        <FromUrl />
      </Suspense>
    </div>
  );
}

// ?suggestionId= and ?wholesalerId= narrow the list
function FromUrl() {
  const t = useTranslations('admin.products');
  const params = useSearchParams();
  const suggestionId = params.get('suggestionId') ?? undefined;
  const wholesalerId = params.get('wholesalerId') ?? '';
  return (
    <>
      {suggestionId && (
        <p className="mb-3 text-sm">
          {t('fromSuggestion')}{' '}
          <Link href="/admin/products" className="underline">
            {t('showAll')}
          </Link>
        </p>
      )}
      <ProductList key={`${suggestionId}-${wholesalerId}`} suggestionId={suggestionId} initialWholesaler={wholesalerId} />
    </>
  );
}
