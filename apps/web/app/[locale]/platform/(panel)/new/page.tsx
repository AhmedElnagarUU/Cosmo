'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { loginCodeProblem } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { platformPost } from '@/lib/platform';
import { Card, ErrorBox, Field, PageTitle } from '@/components/ui';
import { FirstLoginCard } from '@/components/first-login-card';

interface Created {
  wholesalerId: string;
  name: string;
  loginCode: string;
  ownerPhone: string;
  temporaryPassword: string;
}
const EMPTY = { name: '', loginCode: '', ownerName: '', ownerPhone: '', phone: '', address: '' };
const KNOWN = ['invalid_login_code', 'reserved_login_code', 'invalid_phone'] as const;

export default function NewWholesalerPage() {
  const t = useTranslations('platform');
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(`${window.location.origin}/${document.documentElement.lang}/login/`), []);

  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => {
    setError(null); // the message was about the old text
    setForm((f) => ({ ...f, [key]: key === 'loginCode' ? e.target.value.toLowerCase().replace(/\s+/g, '-') : e.target.value }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCreated(await platformPost<Created>('/wholesalers', form));
      setForm(EMPTY);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const problem = (field: keyof typeof EMPTY) => {
    if (!(error instanceof ApiError)) return undefined;
    if (error.details?.field === field) return error.message; // for example, a login code that is taken
    const code = error.fields[field];
    if (!code) return undefined;
    const known = KNOWN.find((k) => k === code);
    return known ? t(known) : t('check');
  };
  const shownOnField = (Object.keys(EMPTY) as Array<keyof typeof EMPTY>).some((k) => problem(k));

  if (created) {
    return (
      <div className="space-y-4">
        <PageTitle>{t('created', { name: created.name })}</PageTitle>
        <p role="status" className="rounded-2xl bg-[var(--soft-peach)] px-4 py-3 text-sm font-medium">
          {t('sendNow')}
        </p>
        <FirstLoginCard details={{ loginCode: created.loginCode, phone: created.ownerPhone, temporaryPassword: created.temporaryPassword }} wholesalerName={created.name} />
        <div className="flex flex-wrap gap-2">
          <Link href={`/platform/wholesalers/${created.wholesalerId}`} className="btn btn-secondary">
            {t('open')}
          </Link>
          <button type="button" className="btn btn-secondary" onClick={() => setCreated(null)}>
            {t('addAnother')}
          </button>
        </div>
      </div>
    );
  }

  const code = form.loginCode.trim();
  return (
    <div>
      <PageTitle>{t('add')}</PageTitle>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          {!shownOnField && <ErrorBox error={error} />}
          <Field label={t('name')} required maxLength={200} value={form.name} onChange={set('name')} error={problem('name')} />
          <div className="space-y-1">
            <Field
              label={t('loginCode')}
              hint={t('loginCodeHelp')}
              dir="ltr"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="nour-pharma"
              required
              maxLength={60}
              value={form.loginCode}
              onChange={set('loginCode')}
              error={problem('loginCode')}
            />
            {!loginCodeProblem(code) && (
              <p className="muted text-xs">
                {t('linkPreview')}:{' '}
                <bdi dir="ltr" className="break-all">
                  {origin}
                  {code}
                </bdi>
              </p>
            )}
          </div>
          <Field label={t('ownerName')} required maxLength={200} value={form.ownerName} onChange={set('ownerName')} error={problem('ownerName')} />
          <Field
            label={t('ownerPhone')}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            dir="ltr"
            placeholder="01012345678"
            required
            value={form.ownerPhone}
            onChange={set('ownerPhone')}
            error={problem('ownerPhone')}
          />
          <Field label={t('phoneOptional')} type="tel" dir="ltr" autoComplete="off" maxLength={30} value={form.phone} onChange={set('phone')} error={problem('phone')} />
          <Field label={t('addressOptional')} maxLength={300} value={form.address} onChange={set('address')} error={problem('address')} />
          <button className="btn btn-primary w-full sm:w-auto" disabled={busy}>
            {t('create')}
          </button>
        </form>
      </Card>
    </div>
  );
}
