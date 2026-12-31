'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { may, useMe } from '@/lib/me-context';
import { Card, ErrorBox, Field, fieldError } from './ui';
import { PaidLeft, PayBadge, type InvoiceMoney } from './pay-badge';
import { ReasonButton } from './reason-button';

export interface SupplierDebt extends Omit<InvoiceMoney, 'status'> {
  receiptId: string;
  amount: string;
  dueDate: string | null;
  linkedPaid: string;
}

// ACC-15: what we owed the supplier before Cosmo (C-119). People with "Money" write it once.
export function SupplierDebtCard({ supplierId, debt, reload }: { supplierId: string; debt: SupplierDebt | null; reload: () => Promise<void> }) {
  const t = useTranslations('supplierDebt');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const { me } = useMe();
  const [form, setForm] = useState<{ amount: string; dueDate: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (!may(me, 'money.manage')) return null;

  async function run(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      await post(path, body);
      await reload();
      setForm(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('title')}</h2>
      <ErrorBox error={error} />
      {debt ? (
        <>
          <PayBadge status="confirmed" payState={debt.payState} late={debt.late} />
          <PaidLeft total={debt.amount} paid={debt.paid} left={debt.left} />
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/app/receipts/${debt.receiptId}`} className="btn btn-secondary">
              {t('open')}
            </Link>
            {debt.linkedPaid === '0.00' && (
              <ReasonButton kind="cancelPayment" label={t('cancel')} className="btn btn-secondary text-red-700" disabled={busy} onReason={(reason) => void run(`/suppliers/${supplierId}/old-debt/cancel`, { reason })} />
            )}
          </div>
        </>
      ) : form ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(`/suppliers/${supplierId}/old-debt`, { amount: form.amount, dueDate: form.dueDate || null });
          }}
        >
          <Field label={t('amount')} required dir="ltr" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={fieldError(error, 'amount', tErr)} />
          <Field label={t('dueDate')} type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} error={fieldError(error, 'dueDate', tErr)} />
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>
              {tApp('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="muted text-sm">{t('help')}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setForm({ amount: '', dueDate: '' })}>
            {t('add')}
          </button>
        </>
      )}
    </Card>
  );
}
