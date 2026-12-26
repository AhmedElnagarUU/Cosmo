'use client';

import { use, useState } from 'react';
import { useTranslations } from 'next-intl';
import { get, patch, post, type FirstLogin } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle, fieldError } from '@/components/ui';
import { FirstLoginCard } from '@/components/first-login-card';
import { useFormat } from '@/components/admin/common';
import { PharmacyList } from '@/components/admin/pharmacy-list';
import { ProductList } from '@/components/admin/product-list';

interface Owner {
  userId: string;
  name: string;
  phone: string;
  isActive: boolean;
}
interface Warehouse {
  id: string;
  name: string;
  loginCode: string;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: string;
  pharmacies: number;
  products: number;
  lastLoginAt: string | null;
  owners: Owner[];
}

export default function WarehousePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('admin.warehouses');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const f = useFormat();
  const { data: w, error, reload } = useLoad(() => get<Warehouse>(`/platform/wholesalers/${id}`), [id]);
  const [form, setForm] = useState<{ name: string; phone: string; address: string } | null>(null);
  const [tab, setTab] = useState<'pharmacies' | 'products'>('pharmacies');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [reset, setReset] = useState<FirstLogin | null>(null);

  if (!w) return error ? <ErrorBox error={error} /> : <Loading />;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    try {
      await work();
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      await patch(`/platform/wholesalers/${id}`, form);
      await reload();
      setForm(null);
    });
  }

  function toggle() {
    const action = w!.isActive ? 'stop' : 'start';
    if (!window.confirm(t(w!.isActive ? 'stopConfirm' : 'startConfirm', { name: w!.name }))) return;
    void run(async () => {
      await post(`/platform/wholesalers/${id}/${action}`);
      await reload();
    });
  }

  function resetPassword(owner: Owner) {
    if (!window.confirm(t('resetConfirm', { name: owner.name, phone: owner.phone }))) return;
    setReset(null);
    void run(async () => setReset(await post<FirstLogin>(`/platform/wholesalers/${id}/owners/${owner.userId}/reset-password`)));
  }

  const bind = (key: 'name' | 'phone' | 'address') => ({
    name: key,
    value: form![key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form!, [key]: e.target.value }),
    error: fieldError(actionError, key, tErr),
  });

  const row = (label: string, value: React.ReactNode) => (
    <>
      <dt className="muted">{label}</dt>
      <dd>{value}</dd>
    </>
  );

  return (
    <div className="space-y-4">
      <PageTitle action={<Badge tone={w.isActive ? 'green' : 'red'}>{w.isActive ? t('active') : t('stopped')}</Badge>}>{w.name}</PageTitle>
      <ErrorBox error={actionError ?? error} />

      <Card className="space-y-3">
        {form ? (
          <form onSubmit={save} className="space-y-3">
            <Field label={t('name')} required maxLength={200} {...bind('name')} />
            <Field label={t('phone')} type="tel" dir="ltr" maxLength={30} {...bind('phone')} />
            <Field label={t('address')} maxLength={300} {...bind('address')} />
            <div className="flex flex-wrap gap-2">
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
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {row(t('loginCode'), <span dir="ltr">{w.loginCode}</span>)}
              {row(t('phone'), w.phone ? <span dir="ltr">{w.phone}</span> : '—')}
              {row(t('address'), w.address || '—')}
              {row(t('createdAt'), f.date(w.createdAt))}
              {row(t('lastLogin'), w.lastLoginAt ? f.dateTime(w.lastLoginAt) : t('never'))}
              {row(t('pharmacies'), f.number(w.pharmacies))}
              {row(t('products'), f.number(w.products))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setForm({ name: w.name, phone: w.phone ?? '', address: w.address ?? '' })}>
                {tApp('edit')}
              </button>
              <button type="button" className={`btn btn-secondary ${w.isActive ? 'text-red-600' : ''}`} disabled={busy} onClick={toggle}>
                {w.isActive ? t('stop') : t('start')}
              </button>
            </div>
          </>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-bold">{t('owners')}</h2>
        {w.owners.map((o) => (
          <div key={o.userId} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div>
                {o.name} {!o.isActive && <Badge tone="red">{t('ownerInactive')}</Badge>}
              </div>
              <div className="muted text-sm" dir="ltr">
                {o.phone}
              </div>
            </div>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => resetPassword(o)}>
              {t('resetPassword')}
            </button>
          </div>
        ))}
      </Card>
      {reset && (
        <>
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('shownOnce')}
          </div>
          <FirstLoginCard key={reset.temporaryPassword} details={reset} wholesalerName={w.name} />
        </>
      )}

      <div className="flex gap-2" role="tablist">
        {(['pharmacies', 'products'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn ${tab === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(k)}>
            {t(k)}
          </button>
        ))}
      </div>
      {tab === 'pharmacies' ? <PharmacyList wholesalerId={id} /> : <ProductList fixedWholesaler={id} />}
    </div>
  );
}
