'use client';

import { useTranslations } from 'next-intl';
import type { PayState } from '@cosmo/shared';
import { Badge, Money } from './ui';

export interface InvoiceMoney {
  status: 'draft' | 'confirmed' | 'cancelled';
  paid: string | null;
  left: string | null;
  payState: PayState | null;
  late: boolean;
}

// The state of a supplier invoice (C-117, C-118). Late is shown in red instead of unpaid or partly paid.
export function PayBadge({ status, payState, late }: Pick<InvoiceMoney, 'status' | 'payState' | 'late'>) {
  const t = useTranslations('receipts');
  if (status !== 'confirmed' || !payState) return <Badge tone={status === 'cancelled' ? 'red' : 'gray'}>{t(status === 'cancelled' ? 'cancelled' : 'draft')}</Badge>;
  if (late) return <Badge tone="red">{t('late')}</Badge>;
  return <Badge tone={payState === 'paid' ? 'green' : payState === 'partly_paid' ? 'blue' : 'accent'}>{t(payState)}</Badge>;
}

// Total, paid, and left in one line
export function PaidLeft({ total, paid, left }: { total: string; paid: string | null; left: string | null }) {
  const t = useTranslations('receipts');
  return (
    <span className="flex flex-wrap gap-x-3 text-sm">
      <span>
        {t('total')}: <b><Money v={total} /></b>
      </span>
      {paid !== null && left !== null && (
        <>
          <span>
            {t('paidAmountShort')}: <Money v={paid} />
          </span>
          <span>
            {t('left')}: <b><Money v={left} /></b>
          </span>
        </>
      )}
    </span>
  );
}
