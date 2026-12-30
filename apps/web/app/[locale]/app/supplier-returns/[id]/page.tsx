'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useDateFormat, useName, type Named } from '@/lib/catalog';
import { Badge, Card, ErrorBox, Loading, PageTitle, Money } from '@/components/ui';

interface SupplierReturn {
  id: string;
  returnNumber: string;
  status: 'confirmed' | 'rejected';
  supplierName: string;
  reason: string;
  note: string | null;
  totalValue: string;
  createdBy: string | null;
  createdAt: string;
  decidedBy: string | null;
  rejectionReason: string | null;
  lines: Array<{ id: string; product: Named; batchNumber: string | null; expiryDate: string | null; stockState: string; quantity: number; costPrice: string }>;
}

const tone = { confirmed: 'green', rejected: 'red' } as const;

// Rejected returns are from before C-65 changed. New ones are confirmed at once.
export default function SupplierReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('supplierReturns');
  const tApp = useTranslations('app');
  const name = useName();
  const fmt = useDateFormat();
  const { data, error } = useLoad(() => get<SupplierReturn>(`/supplier-returns/${id}`), [id]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <PageTitle action={<Badge tone={tone[data.status]}>{t(data.status)}</Badge>}>
        <span dir="ltr">{data.returnNumber}</span> · {data.supplierName}
      </PageTitle>
      <Card className="space-y-1 text-sm">
        <div>
          {t('reason')}: {t(data.reason)}
          {data.note && ` · ${data.note}`}
        </div>
        <div className="muted">
          {data.createdBy} · {fmt(data.createdAt, true)}
        </div>
        {data.rejectionReason && (
          <div className="text-red-700">
            {t('rejected')}: {data.rejectionReason} ({data.decidedBy})
          </div>
        )}
      </Card>
      <Card className="space-y-2">
        <ul className="divide-y divide-[var(--line)] text-sm">
          {data.lines.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{name(l.product)}</span>
                <span className="muted" dir="ltr">
                  {' '}
                  · {l.batchNumber ?? '—'}
                </span>
                <span className="muted"> · {t(l.stockState)}</span>
              </span>
              <span>
                {l.quantity} × <span><Money v={l.costPrice} /></span>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-[var(--line)] pt-2 font-bold">
          <span>{t('value')}</span>
          <span><Money v={data.totalValue} /></span>
        </div>
      </Card>
      <Link href="/app/supplier-returns" className="btn btn-secondary">
        {tApp('back')}
      </Link>
    </div>
  );
}
