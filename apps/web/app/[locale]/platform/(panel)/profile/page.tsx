'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { platformPost, usePlatform } from '@/lib/platform';
import { Link, useRouter } from '@/i18n/navigation';
import { passwordProblem } from '@cosmo/shared';
import { Card, ErrorBox, Field, PageTitle, fieldError } from '@/components/ui';
import { NewPasswordField } from '@/components/new-password';
import { Icon } from '@/components/icon';
import { LanguageSwitch } from '@/components/language-switch';

export default function PlatformProfilePage() {
  const t = useTranslations('platform');
  const tPass = useTranslations('changePassword');
  const tErr = useTranslations('errors');
  const { me, reload } = usePlatform();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState('');
  const [saved, setSaved] = useState(false);

  const own = [me.email.split('@')[0]!];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const problem = passwordProblem(next, own);
    if (problem) return setLocal(tErr(problem));
    if (next !== repeat) return setLocal(tPass('mismatch'));
    setLocal('');
    setBusy(true);
    try {
      await platformPost('/change-password', { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setRepeat('');
      setSaved(true);
      const first = me.mustChangePassword;
      await reload();
      if (first) router.replace('/platform');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>{t('account')}</PageTitle>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold break-words">{me.name}</div>
          <bdi dir="ltr" className="muted text-sm break-all">
            {me.email}
          </bdi>
        </div>
        <LanguageSwitch />
      </Card>
      {!me.mustChangePassword && (
        <Link href="/platform/activity" className="block md:hidden">
          <Card className="flex items-center gap-3 font-semibold">
            <Icon name="pulse" />
            <span className="flex-1">{t('log')}</span>
            <Icon name="arrow" />
          </Card>
        </Link>
      )}
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h2 className="font-bold">{t('changePassword')}</h2>
          {me.mustChangePassword && <p className="rounded-2xl bg-[var(--soft-peach)] px-3 py-2 text-sm">{t('firstTime')}</p>}
          <ErrorBox error={error} />
          {local && (
            <p role="alert" className="text-sm text-red-600">
              {local}
            </p>
          )}
          {saved && (
            <p role="status" className="text-sm text-green-700">
              {t('passwordSaved')}
            </p>
          )}
          <input type="text" autoComplete="username" value={me.email} readOnly hidden />
          <Field label={tPass('current')} type="password" autoComplete="current-password" dir="ltr" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          <NewPasswordField value={next} onChange={setNext} own={own} dir="ltr" error={fieldError(error, 'newPassword', tErr)} />
          <Field label={tPass('repeat')} type="password" autoComplete="new-password" dir="ltr" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          <button className="btn btn-primary w-full sm:w-auto" disabled={busy}>
            {tPass('submit')}
          </button>
        </form>
      </Card>
      {!me.mustChangePassword && (
        <p className="muted text-xs">
          {t('lostPhone')}{' '}
          <bdi dir="ltr" className="break-all">
            platform:reset-admin
          </bdi>
        </p>
      )}
    </div>
  );
}
