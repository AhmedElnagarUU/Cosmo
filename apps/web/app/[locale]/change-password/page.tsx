'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { get, post, type Me } from '@/lib/api';
import { passwordProblem } from '@cosmo/shared';
import { ErrorBox, Field, fieldError } from '@/components/ui';
import { NewPasswordField } from '@/components/new-password';
import { AuthShell } from '@/components/auth-shell';

// Required at first login and after a reset (C-29, C-48). Also used to change a password later.
export default function ChangePasswordPage() {
  const t = useTranslations('changePassword');
  const tErr = useTranslations('errors');
  const tApp = useTranslations('app');
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<string | null>(null);

  useEffect(() => {
    get<Me>('/me').then(setMe).catch(() => router.replace('/'));
  }, [router]);

  const own = me ? [me.wholesaler.loginCode] : [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const problem = passwordProblem(next, own);
    if (problem) return setLocal(tErr(problem));
    if (next !== repeat) return setLocal(t('mismatch'));
    setLocal(null);
    setBusy(true);
    try {
      await post('/auth/change-password', { currentPassword: current, newPassword: next });
      router.replace('/app');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <form onSubmit={submit} className="space-y-5">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          {me?.mustChangePassword && <p className="muted text-sm">{t('firstTime')}</p>}
          <ErrorBox error={error} />
          {local && (
            <p role="alert" className="text-sm text-red-600">
              {local}
            </p>
          )}
          <Field icon="key" label={t('current')} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          <NewPasswordField value={next} onChange={setNext} own={own} error={fieldError(error, 'newPassword', tErr)} />
          <Field icon="lock" label={t('repeat')} type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          <button className="btn btn-primary min-h-13 w-full" disabled={busy || !me}>
            {t('submit')}
          </button>
          {me && !me.mustChangePassword && (
            <button type="button" className="btn btn-secondary w-full" onClick={() => router.back()}>
              {tApp('cancel')}
            </button>
          )}
      </form>
    </AuthShell>
  );
}
