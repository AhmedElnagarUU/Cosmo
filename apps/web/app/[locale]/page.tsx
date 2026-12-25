'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { Card, Field } from '@/components/ui';
import { LanguageSwitch } from '@/components/language-switch';

// People may paste the whole login link instead of typing the code
function readLoginCode(text: string): string {
  const code = /\/login\/([^/?#\s]+)/.exec(text)?.[1] ?? text;
  return code.trim().toLowerCase();
}

// The start page. A logged-in person goes to the app. Others are sent to their wholesaler's login link.
// The installed app has no address bar, so a new person types the wholesaler code here.
// "?change" shows the form even when this phone remembers a wholesaler.
export default function StartPage() {
  const t = useTranslations();
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [code, setCode] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('change')) {
      setChecked(true);
      return;
    }
    get('/me')
      .then(() => router.replace('/app'))
      .catch(() => {
        let last: string | null = null;
        try {
          last = localStorage.getItem('cosmo.loginCode');
        } catch {}
        if (last) router.replace(`/login/${last}`);
        else setChecked(true);
      });
  }, [router]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const loginCode = readLoginCode(code);
    if (loginCode) router.push(`/login/${encodeURIComponent(loginCode)}`);
  }

  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Card className="space-y-3 text-center">
        <h1 className="text-2xl font-bold text-[var(--color-brand)]">{t('app.name')}</h1>
        {checked ? (
          <form onSubmit={submit} className="space-y-3 text-start">
            <p className="muted">{t('login.noCode')}</p>
            <Field
              label={t('login.code')}
              name="loginCode"
              dir="ltr"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="nour-pharma"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button className="btn btn-primary w-full">{t('login.continue')}</button>
          </form>
        ) : (
          <p className="muted">{t('app.loading')}</p>
        )}
        <LanguageSwitch />
      </Card>
    </main>
  );
}
