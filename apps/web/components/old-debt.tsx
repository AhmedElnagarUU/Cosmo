'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { Card, ErrorBox, Field, Money, fieldError } from './ui';
import { ReasonButton } from './reason-button';

interface OldDebt {
  oldDebt: { invoiceId: string; amount: string; remaining: string; dueDate: string } | null;
}

// ACC-14: what the customer owed before Cosmo (C-112). People with "Money" write it once.
export function OldDebtCard({ customerId, creditDays }: { customerId: string; creditDays: number }) {
  const t = useTranslations('oldDebt');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const fmt = useDateFormat();
  const { me } = useMe();
  const canWrite = may(me, 'money.manage');
  const { data, setData } = useLoad(() => get<OldDebt>(`/customers/${customerId}/old-debt`), [customerId]);
  const [form, setForm] = useState<{ amount: string; dueDate: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function run(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      setData(await post<OldDebt>(path, body));
      setForm(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!data || (!data.oldDebt && !canWrite)) return null;
  const d = data.oldDebt;
  const start = () => setForm({ amount: '', dueDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + creditDays * 86_400_000)) });

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('title')}</h2>
      <ErrorBox error={error} />
      {d ? (
        <>
          <div>
            <div className="text-lg font-bold">
              <Money v={d.amount} />
            </div>
            <div className="muted text-sm">
              {t('remaining')}: <Money v={d.remaining} /> · {t('dueDate')}: {fmt(d.dueDate)}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/app/invoices/${d.invoiceId}`} className="btn btn-secondary">
              {t(canWrite && d.remaining !== '0.00' ? 'pay' : 'open')}
            </Link>
            {canWrite && d.remaining === d.amount && (
              <ReasonButton kind="cancelPayment" label={t('cancel')} className="btn btn-secondary text-red-700" disabled={busy} onReason={(reason) => void run(`/customers/${customerId}/old-debt/cancel`, { reason })} />
            )}
          </div>
        </>
      ) : form ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(`/customers/${customerId}/old-debt`, form);
          }}
        >
          <Field label={t('amount')} required dir="ltr" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={fieldError(error, 'amount', tErr)} />
          <Field label={t('dueDate')} hint={t('dueHint')} type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} error={fieldError(error, 'dueDate', tErr)} />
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
          <button type="button" className="btn btn-secondary" onClick={start}>
            {t('add')}
          </button>
        </>
      )}
    </Card>
  );
}
