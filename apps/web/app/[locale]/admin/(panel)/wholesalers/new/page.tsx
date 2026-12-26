'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { post, type FirstLogin } from '@/lib/api';
import { Card, ErrorBox, Field, PageTitle, fieldError } from '@/components/ui';
import { FirstLoginCard } from '@/components/first-login-card';

export default function NewWarehousePage() {
  const t = useTranslations('admin.warehouses');
  const tErr = useTranslations('errors');
  const [form, setForm] = useState({ name: '', loginCode: '', ownerName: '', ownerPhone: '', phone: '', address: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<{ id: string; firstLogin: FirstLogin } | null>(null);

  const bind = (key: keyof typeof form) => ({
    name: key,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }),
    error: fieldError(error, key, tErr),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCreated(await post<{ id: string; firstLogin: FirstLogin }>('/platform/wholesalers', form));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="space-y-4">
        <PageTitle>{t('created')}</PageTitle>
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t('shownOnce')}
        </div>
        <p className="text-sm">
          {t('loginCode')}: <span dir="ltr" className="font-mono font-bold">{created.firstLogin.loginCode}</span>
        </p>
        <FirstLoginCard details={created.firstLogin} wholesalerName={form.name} />
        <Link href={`/admin/wholesalers/${created.id}`} className="btn btn-secondary">
          {t('open')}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageTitle>{t('add')}</PageTitle>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <ErrorBox error={error} />
          <Field label={t('name')} required maxLength={200} {...bind('name')} />
          <Field label={t('loginCode')} hint={t('loginCodeHint')} dir="ltr" autoCapitalize="none" required minLength={3} maxLength={60} {...bind('loginCode')} />
          <Field label={t('ownerName')} required maxLength={200} {...bind('ownerName')} />
          <Field label={t('ownerPhone')} type="tel" inputMode="tel" dir="ltr" required {...bind('ownerPhone')} />
          <Field label={t('phone')} type="tel" inputMode="tel" dir="ltr" maxLength={30} {...bind('phone')} />
          <Field label={t('address')} maxLength={300} {...bind('address')} />
          <button className="btn btn-primary w-full" disabled={busy}>
            {t('create')}
          </button>
        </form>
      </Card>
    </div>
  );
}
