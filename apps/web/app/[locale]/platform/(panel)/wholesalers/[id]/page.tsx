'use client';

import { use, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { FirstLogin } from '@/lib/api';
import { Link } from '@/i18n/navigation';
import { platformGet, platformPatch, platformPost, type WholesalerDetails } from '@/lib/platform';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle } from '@/components/ui';
import { Icon } from '@/components/icon';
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

      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['pharmacies', 'users', 'seePharmacies'],
            ['products', 'box', 'seeProducts'],
          ] as const
        ).map(([path, icon, label]) => (
          <Link key={path} href={`/platform/${path}?wholesalerId=${id}`} className="block">
            <Card className="flex items-center gap-3 font-semibold hover:border-brand">
              <Icon name={icon} />
              <span className="min-w-0 flex-1">{t(label)}</span>
              <Icon name="arrow" />
            </Card>
          </Link>
        ))}
      </div>

      <Details data={data} onSaved={setData} />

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

// The name, phone, and address. The login code never changes.
function Details({ data, onSaved }: { data: WholesalerDetails; onSaved: (w: WholesalerDetails) => void }) {
  const t = useTranslations('platform');
  const [form, setForm] = useState<{ name: string; phone: string; address: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await platformPatch<WholesalerDetails>(`/wholesalers/${data.id}`, form));
      setForm(null);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{t('details')}</h2>
        {!form && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSaved(false);
              setError(null);
              setForm({ name: data.name, phone: data.phone ?? '', address: data.address ?? '' });
            }}
          >
            {t('editDetails')}
          </button>
        )}
      </div>
      {saved && (
        <p role="status" className="text-sm text-green-700 dark:text-green-300">
          {t('saved')}
        </p>
      )}
      {form ? (
        <form onSubmit={submit} className="space-y-4">
          <ErrorBox error={error} />
          <Field label={t('name')} required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label={t('phone')} type="tel" dir="ltr" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Field label={t('address')} maxLength={300} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {t('save')}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setForm(null)}>
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="muted">{t('phone')}</dt>
          <dd className="break-all">{data.phone ? <bdi dir="ltr">{data.phone}</bdi> : '—'}</dd>
          <dt className="muted">{t('address')}</dt>
          <dd className="break-words">{data.address ?? '—'}</dd>
        </dl>
      )}
    </Card>
  );
}
