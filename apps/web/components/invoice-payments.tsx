'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PAYMENT_METHODS, fromPiasters, toPiasters } from '@cosmo/shared';
import { post } from '@/lib/api';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { newTapKey } from '@/lib/tap-key';
import { Badge, Card, ErrorBox, Field, Money, SelectField, fieldError } from './ui';
import type { InvoiceMoney } from './pay-badge';

export interface InvoiceWithPayments extends InvoiceMoney {
  id: string;
  supplierId: string;
  totalAmount: string;
  dueDate: string | null;
  linkedPaid: string | null;
  payments: Array<{ id: string; amount: string; method: string; paidOn: string; reference: string | null; by: string | null; cancelledAt: string | null; cancelReason: string | null }>;
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

// A saved invoice: total, paid, left, its payments, and a new payment by people with "Money" (C-117, A-40)
export function InvoicePayments({ invoice, reload }: { invoice: InvoiceWithPayments; reload: () => Promise<void> }) {
  const t = useTranslations('receipts');
  const tM = useTranslations('methods');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const fmt = useDateFormat();
  const { me } = useMe();
  const [form, setFormValue] = useState<{ amount: string; method: string; paidOn: string; reference: string } | null>(null);
  // One key for one payment. Another amount is another payment.
  const tapKey = useRef<string | null>(null);
  const setForm = (v: typeof form) => {
    tapKey.current = null;
    setFormValue(v);
  };
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const { paid, left, linkedPaid } = invoice;
  // What was paid by payments without an invoice, and by returns
  const general = toPiasters(paid!) - toPiasters(linkedPaid!);

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('payments')}</h2>
      <div className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['total', invoice.totalAmount],
            ['paidAmountShort', paid!],
            ['left', left!],
          ] as const
        ).map(([key, value]) => (
          <div key={key}>
            <div className="text-sm font-bold">
              <bdi dir="ltr">{value}</bdi>
            </div>
            <div className="muted text-xs">{t(key)}</div>
          </div>
        ))}
      </div>
      {invoice.dueDate && <p className="muted text-sm">{t('dueBy', { date: fmt(invoice.dueDate) })}</p>}
      {invoice.payments.length === 0 && general === 0 && <p className="muted text-sm">{t('noPayments')}</p>}
      <ul className="divide-y divide-[var(--line)] text-sm">
        {invoice.payments.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className={p.cancelledAt ? 'muted line-through' : ''}>
              <b>
                <Money v={p.amount} />
              </b>{' '}
              · {tM(p.method)} · {fmt(p.paidOn)} · {p.by}
              {p.reference && <bdi dir="ltr"> · {p.reference}</bdi>}
            </span>
            {p.cancelledAt && <Badge tone="red">{t('cancelledPayment', { reason: p.cancelReason ?? '' })}</Badge>}
          </li>
        ))}
        {general > 0 && (
          <li className="flex flex-wrap justify-between gap-2 py-2">
            <span>{t('fromGeneral')}</span>
            <b>
              <Money v={fromPiasters(general)} />
            </b>
          </li>
        )}
      </ul>
      {may(me, 'money.manage') &&
        left !== '0.00' &&
        (form ? (
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                tapKey.current ??= newTapKey();
                await post('/supplier-payments', { supplierId: invoice.supplierId, receiptId: invoice.id, ...form, reference: form.reference || null }, { 'Idempotency-Key': tapKey.current });
                await reload();
                setForm(null);
              } catch (err) {
                setError(err);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={t('amount')} required dir="ltr" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={fieldError(error, 'amount', tErr)} />
            <SelectField label={t('method')} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {tM(m)}
                </option>
              ))}
            </SelectField>
            <Field label={t('paidOn')} type="date" required value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} />
            <Field label={t('reference')} dir="ltr" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            <div className="md:col-span-2">
              <ErrorBox error={error} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={busy}>
                {t('savePayment')}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>
                {tApp('cancel')}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={() => setForm({ amount: left!, method: 'cash', paidOn: today(), reference: '' })}>
            {t('record')}
          </button>
        ))}
    </Card>
  );
}
