'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { usePages } from '@/lib/use-pages';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { Card, ErrorBox, Field, Loading, Meta, PageTitle, fieldError } from '@/components/ui';
import { SupplierPicker, type PickedSupplier } from '@/components/supplier-picker';
import { PaidLeft, PayBadge, type InvoiceMoney } from '@/components/pay-badge';

interface Row extends InvoiceMoney {
  id: string;
  number: string | null;
  supplierName: string;
  supplierInvoiceNumber: string | null;
  total: string;
  isOldDebt: boolean;
  at: string;
}
type Supplier = { id: string; name: string; isActive: boolean };

const STATES = ['draft', 'unpaid', 'partly_paid', 'paid', 'late'] as const;

// STK-01: the invoices of suppliers, with what is paid and left on each (C-117)
export default function ReceiptsPage() {
  const t = useTranslations('receipts');
  const tApp = useTranslations('app');
  const fmt = useDateFormat();
  const { me } = useMe();
  const canCreate = may(me, 'suppliers.manage');
  // The filters are in the address, so a line of the home page opens exactly its list
  const search = useSearchParams();
  const pay = STATES.find((x) => x === search.get('pay')) ?? '';
  const supplierId = search.get('supplierId') ?? '';
  const filter = (next: { pay?: string; supplierId?: string }) => {
    const q = new URLSearchParams(Object.entries({ pay, supplierId, ...next }).filter(([, v]) => v)).toString();
    window.history.replaceState(null, '', q ? `?${q}` : window.location.pathname);
  };
  const query = new URLSearchParams({
    ...(pay === 'draft' ? { status: 'draft' } : pay && { pay }),
    ...(supplierId && { supplierId }),
  }).toString();
  const { data, error, showMore } = usePages<{ items: Row[] }>('/receipts', query);
  const suppliers = useLoad(() => get<{ items: Supplier[] }>('/suppliers?status=all'));

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      {canCreate && <NewInvoice suppliers={suppliers.data?.items.filter((s) => s.isActive) ?? []} />}
      <div className="chips" role="group" aria-label={t('stateFilter')}>
        {(['', ...STATES] as const).map((x) => (
          <button key={x} type="button" className="chip" aria-pressed={pay === x} onClick={() => filter({ pay: x })}>
            {t(x || 'all')}
          </button>
        ))}
      </div>
      <select className="field" aria-label={t('supplier')} value={supplierId} onChange={(e) => filter({ supplierId: e.target.value })}>
        <option value="">{t('allSuppliers')}</option>
        {suppliers.data?.items.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data.items.map((r) => (
            <Link key={r.id} href={`/app/receipts/${r.id}`} className="block">
              <Card className="space-y-1 hover:border-brand">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-semibold break-words">{r.supplierName}</span>
                  <PayBadge {...r} />
                </div>
                <div className="muted text-sm">
                  <Meta items={[r.isOldDebt ? t('oldDebt') : (r.supplierInvoiceNumber ?? r.number), fmt(r.at)]} />
                </div>
                <PaidLeft total={r.total} paid={r.paid} left={r.left} />
              </Card>
            </Link>
          ))}
        </div>
      )}
      {data?.more && (
        <button type="button" className="btn btn-secondary w-full" onClick={showMore}>
          {tApp('showMore')}
        </button>
      )}
    </div>
  );
}

// Choose the supplier, or add a new one without leaving, then the invoice page opens
function NewInvoice({ suppliers }: { suppliers: Supplier[] }) {
  const t = useTranslations('receipts');
  const tErr = useTranslations('errors');
  const router = useRouter();
  const [supplier, setSupplier] = useState<PickedSupplier | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // A supplier that was just added, so a second try does not add it again
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Card>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            let id = adding ? added : supplier?.id;
            if (!id) {
              id = (await post<{ id: string }>('/suppliers', { name, phone: phone || null })).id;
              setAdded(id);
            }
            router.push(`/app/receipts/${(await post<{ id: string }>('/receipts', { supplierId: id })).id}`);
          } catch (err) {
            setError(err);
            setBusy(false);
          }
        }}
      >
        {!adding ? (
          <SupplierPicker
            suppliers={suppliers}
            value={supplier}
            onPick={setSupplier}
            onNew={(typed) => {
              setSupplier(null);
              setName(typed);
              setAdded(null);
              setAdding(true);
            }}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <Field
              label={t('supplierName')}
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setAdded(null);
              }}
              error={fieldError(error, 'name', tErr)}
            />
            <Field label={t('supplierPhone')} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={fieldError(error, 'phone', tErr)} />
          </div>
        )}
        <ErrorBox error={error} />
        <button className="btn btn-primary w-full sm:w-auto" disabled={busy || (!adding && !supplier)}>
          {t('new')}
        </button>
        {adding && (
          <button type="button" className="btn btn-secondary w-full sm:ms-2 sm:w-auto" onClick={() => setAdding(false)}>
            {t('chooseExisting')}
          </button>
        )}
      </form>
    </Card>
  );
}
