'use client';

import { use, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FirstLogin } from '@/lib/api';
import { platformGet, platformPost, type WholesalerDetails } from '@/lib/platform';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { FirstLoginCard } from '@/components/first-login-card';
import { ConfirmDialog } from '@/components/platform/confirm-dialog';
import { Totals } from '@/components/platform/totals';

type Ask = { kind: 'stop' } | { kind: 'start' } | { kind: 'reset'; owner: { id: string; name: string } };

export default function WholesalerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('platform');
  const fmt = useDateFormat();
  const { data, error: loadError, setData } = useLoad(() => platformGet<WholesalerDetails>(`/wholesalers/${id}`), [id]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState('');
  const [reset, setReset] = useState<FirstLogin | null>(null);

  if (loadError) return <ErrorBox error={loadError} />;
  if (!data) return <Loading />;

  const open = (next: Ask) => {
    setError(null);
    setDone('');
    setAsk(next);
  };

  async function confirmed() {
    if (!ask) return;
    setBusy(true);
    setError(null);
    try {
      if (ask.kind === 'reset') {
        setReset(await platformPost<FirstLogin>(`/wholesalers/${id}/reset-owner-password`, { ownerId: ask.owner.id }));
      } else {
        setData(await platformPost<WholesalerDetails>(`/wholesalers/${id}/${ask.kind === 'stop' ? 'deactivate' : 'activate'}`));
        setDone(ask.kind === 'stop' ? t('nowStopped') : t('nowActive'));
      }
      setAsk(null);
      window.scrollTo({ top: 0 }); // the result is shown at the top
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle action={<Badge tone={data.isActive ? 'green' : 'red'}>{data.isActive ? t('active') : t('stopped')}</Badge>}>{data.name}</PageTitle>
      {done && (
        <p role="status" className="rounded-2xl bg-[var(--soft-blue)] px-4 py-3 text-sm font-medium">
          {done}
        </p>
      )}

      {reset && (
        <>
          <p role="status" className="rounded-2xl bg-[var(--soft-peach)] px-4 py-3 text-sm font-medium">
            {t('sendNow')}
          </p>
          <FirstLoginCard details={reset} wholesalerName={data.name} />
        </>
      )}

      <Card className="space-y-3">
        <Totals totals={data.totals} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="muted">{t('loginCode')}</dt>
          <dd className="break-all">
            <bdi dir="ltr">{data.loginCode}</bdi>
          </dd>
          <dt className="muted">{t('lastActivity')}</dt>
          <dd>
            <bdi>{data.totals.lastActivityAt ? fmt(data.totals.lastActivityAt, true) : t('never')}</bdi>
          </dd>
        </dl>
        <p className="muted text-xs">
          {t('since', { date: fmt(data.createdAt) })} · {t('privacy')}
        </p>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-bold">{t('owners')}</h2>
        <ul className="divide-y divide-[var(--line)]">
          {data.owners.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="font-medium break-words">{o.name}</div>
                <bdi dir="ltr" className="muted text-sm">
                  {o.phone}
                </bdi>
              </div>
              {o.isActive ? (
                <button type="button" className="btn btn-secondary" onClick={() => open({ kind: 'reset', owner: o })}>
                  {t('reset')}
                </button>
              ) : (
                <Badge>{t('ownerOff')}</Badge>
              )}
            </li>
          ))}
        </ul>
        <p className="muted text-sm">{t('ownersHelp')}</p>
      </Card>

      <Card className="space-y-3">
        <p className="text-sm">{data.isActive ? t('stopHelp') : t('startHelp')}</p>
        {data.isActive ? (
          <button type="button" className="btn btn-secondary text-red-700 dark:text-red-300" onClick={() => open({ kind: 'stop' })}>
            {t('stop')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'start' })}>
            {t('start')}
          </button>
        )}
      </Card>

      {ask?.kind === 'stop' && (
        <ConfirmDialog danger title={t('stopTitle', { name: data.name })} confirm={t('stopConfirm')} busy={busy} error={error} onConfirm={confirmed} onClose={() => setAsk(null)}>
          <ul className="list-disc space-y-2 ps-5">
            <li>{t('stopText1')}</li>
            <li>{t('stopText2')}</li>
            <li>{t('stopText3')}</li>
          </ul>
        </ConfirmDialog>
      )}
      {ask?.kind === 'start' && (
        <ConfirmDialog title={t('startTitle', { name: data.name })} confirm={t('startConfirm')} busy={busy} error={error} onConfirm={confirmed} onClose={() => setAsk(null)}>
          <p>{t('startText')}</p>
        </ConfirmDialog>
      )}
      {ask?.kind === 'reset' && (
        <ConfirmDialog title={t('resetTitle', { name: ask.owner.name })} confirm={t('resetConfirm')} busy={busy} error={error} onConfirm={confirmed} onClose={() => setAsk(null)}>
          <p>{t('ownersHelp')}</p>
          <p>{t('resetText')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
