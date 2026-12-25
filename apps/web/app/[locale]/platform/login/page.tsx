'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { platformPost } from '@/lib/platform';
import { Card, ErrorBox, Field } from '@/components/ui';
import { AuthShell } from '@/components/auth-shell';
import { LanguageSwitch } from '@/components/language-switch';

// Email, password, and the 6-digit code, together. The answer never says which one was wrong.
export default function PlatformLoginPage() {
  const t = useTranslations('platform');
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => setEnded(new URLSearchParams(window.location.search).has('ended')), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setEnded(false);
    try {
      await platformPost('/login', { email, password, code });
      router.replace('/platform');
    } catch (err) {
      setError(err);
      setCode(''); // a code works once, so the next try needs a new one
      setBusy(false);
    }
  }

  const fields = error instanceof ApiError ? error.fields : {};
  const off = error instanceof ApiError && error.status === 404;
  return (
    <AuthShell>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h1 className="text-xl font-bold">{t('title')}</h1>
          {ended && (
            <p role="status" className="rounded-2xl bg-[var(--soft-peach)] px-3 py-2 text-sm">
              {t('ended')}
            </p>
          )}
          {off ? (
            <p role="alert" className="text-sm">
              {t('off')}
            </p>
          ) : (
            <ErrorBox error={error} />
          )}
          <Field
            label={t('email')}
            type="email"
            autoComplete="username"
            dir="ltr"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email && t('invalid_email')}
          />
          <Field label={t('password')} type="password" autoComplete="current-password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field
            label={t('code')}
            hint={t('codeHelp')}
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            maxLength={7}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={fields.code && t('invalid_code')}
          />
          <button className="btn btn-primary w-full" disabled={busy}>
            {t('login')}
          </button>
          <div className="text-center">
            <LanguageSwitch />
          </div>
        </form>
      </Card>
    </AuthShell>
  );
}
