'use client';

import { use, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { ErrorBox, Field, fieldError } from '@/components/ui';
import { Icon } from '@/components/icon';
import { AUTH_CORNER, AuthShell } from '@/components/auth-shell';
import { LanguageSwitch } from '@/components/language-switch';

// Each wholesaler has its own login link, for example /ar/login/ahmed-pharma (C-86)
export default function LoginPage({ params }: { params: Promise<{ loginCode: string }> }) {
  const { loginCode } = use(params);
  const t = useTranslations('login');
  const tErr = useTranslations('errors');
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/auth/login', { loginCode, phone, password });
      try {
        localStorage.setItem('cosmo.loginCode', loginCode);
      } catch {}
      router.replace('/app');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <AuthShell top={<LanguageSwitch className={AUTH_CORNER} />}>
      <form onSubmit={submit} className="space-y-5">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <ErrorBox error={error} />
          <Field
            icon="phone"
            label={t('phone')}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="username"
            dir="ltr"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldError(error, 'phone', tErr)}
          />
          <Field
            icon="lock"
            label={t('password')}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="btn btn-primary min-h-13 w-full" disabled={busy}>
            {t('submit')}
          </button>
          <div className="text-center">
            <Link href={`/login/${loginCode}/forgot`} className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand-text)] underline-offset-4 hover:underline">
              {t('forgot')}
            </Link>
          </div>
          <div className="border-t border-[var(--line)] pt-5">
            <Link href="/?change" className="btn btn-secondary w-full text-sm">
              <Icon name="shop" size={18} />
              {t('changeWholesaler')}
            </Link>
          </div>
      </form>
    </AuthShell>
  );
}
