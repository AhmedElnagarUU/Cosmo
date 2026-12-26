'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { Card, ErrorBox, Field, fieldError } from '@/components/ui';
import { LanguageSwitch } from '@/components/language-switch';

export default function AdminLoginPage() {
  const t = useTranslations('admin.login');
  const tErr = useTranslations('errors');
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/platform/login', { email, password, code });
      router.replace('/admin');
    } catch (err) {
      setError(err);
      setCode('');
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h1 className="text-xl font-bold">{t('title')}</h1>
          <ErrorBox error={error} />
          <Field label={t('email')} name="email" type="email" autoComplete="username" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError(error, 'email', tErr)} />
          <Field label={t('password')} name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field label={t('code')} hint={t('codeHint')} name="code" autoComplete="one-time-code" dir="ltr" required value={code} onChange={(e) => setCode(e.target.value)} error={fieldError(error, 'code', tErr)} />
          <button className="btn btn-primary w-full" disabled={busy}>
            {t('submit')}
          </button>
          <div className="text-end">
            <LanguageSwitch />
          </div>
        </form>
      </Card>
    </main>
  );
}
