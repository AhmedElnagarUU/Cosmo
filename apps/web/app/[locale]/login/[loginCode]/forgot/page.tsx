'use client';

import { use, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { ErrorBox, Field, fieldError } from '@/components/ui';
import { Icon } from '@/components/icon';
import { AuthShell } from '@/components/auth-shell';

// C-87: the request goes to the wholesaler, who sends a temporary password by WhatsApp
export default function ForgotPage({ params }: { params: Promise<{ loginCode: string }> }) {
  const { loginCode } = use(params);
  const t = useTranslations('forgot');
  const tLogin = useTranslations('login');
  const tErr = useTranslations('errors');
  const [phone, setPhone] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/auth/forgot-password', { loginCode, phone });
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        {done ? (
          <p role="status" className="rounded-2xl bg-[var(--soft-blue)] px-4 py-3">{t('done')}</p>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <p className="muted text-sm">{t('help')}</p>
            <ErrorBox error={error} />
            <Field
              icon="phone"
              label={tLogin('phone')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={fieldError(error, 'phone', tErr)}
            />
            <button className="btn btn-primary min-h-13 w-full" disabled={busy}>
              {t('submit')}
            </button>
          </form>
        )}
        <Link href={`/login/${loginCode}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand-text)] underline-offset-4 hover:underline gap-1">
          <Icon name="chevron" size={16} />
          {t('backToLogin')}
        </Link>
      </div>
    </AuthShell>
  );
}
