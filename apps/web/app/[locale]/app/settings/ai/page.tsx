'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AiSettings, AiUsageSummary } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { get, patch } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { isOwner, useMe } from '@/lib/me-context';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle } from '@/components/ui';

// OWN-16: the AI switch, the monthly limit, and this month's use per feature (C-95)
export default function AiSettingsPage() {
  const t = useTranslations('ai');
  const tApp = useTranslations('app');
  const tNav = useTranslations('nav');
  const locale = useLocale();
  const { me } = useMe();
  const owner = isOwner(me);

  const settings = useLoad(() => (owner ? get<AiSettings>('/ai/settings') : Promise.resolve(null)), [owner]);
  const usage = useLoad(() => (owner ? get<AiUsageSummary>('/ai/usage') : Promise.resolve(null)), [owner]);

  const [enabled, setEnabled] = useState(false);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error?: unknown } | null>(null);

  useEffect(() => {
    if (settings.data) {
      setEnabled(settings.data.enabled);
      setLimit(settings.data.monthlyLimitUsd);
    }
  }, [settings.data]);

  if (!owner) return <ErrorBox error={new Error('not allowed')} />;
  if (settings.error) return <ErrorBox error={settings.error} />;
  if (!settings.data) return <Loading />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      settings.setData(await patch<AiSettings>('/ai/settings', { enabled, monthlyLimitUsd: limit.trim() }));
      setResult({});
      await usage.reload();
    } catch (error) {
      setResult({ error });
    } finally {
      setBusy(false);
    }
  }

  const dateTime = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' });
  const u = usage.data;

  return (
    <div className="space-y-4">
      <PageTitle action={<Link href="/app/settings" className="btn btn-secondary">{tNav('settings')}</Link>}>{t('title')}</PageTitle>
      <p className="muted text-sm">{t('intro')}</p>

      <Card className="space-y-4">
        {!settings.data.configured && (
          <div role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('notConfigured')}
          </div>
        )}
        <form className="space-y-4" onSubmit={save}>
          {result && (result.error ? <ErrorBox error={result.error} /> : <p role="status" className="text-sm text-green-700">{tApp('saved')}</p>)}
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>
              <span className="font-medium">{t('enabled')}</span>
              <span className="muted block text-sm">{t('offHint')}</span>
            </span>
          </label>
          <Field label={t('monthlyLimit')} inputMode="decimal" dir="ltr" required value={limit} onChange={(e) => setLimit(e.target.value)} hint={t('limitHint')} />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            {settings.data.enabled && (
              <Link href="/app/cart/from-list" className="btn btn-secondary">
                {t('readTitle')}
              </Link>
            )}
          </div>
        </form>
      </Card>

      {usage.error && <ErrorBox error={usage.error} />}
      {u && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">{t('usageTitle', { month: u.month })}</h2>
          <p>{t('spent', { spent: u.spentUsd, limit: u.limitUsd })}</p>
          {u.features.length === 0 ? (
            <p className="muted text-sm">{t('noUsage')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start">
                    <th className="py-1 text-start">{t('feature')}</th>
                    <th className="py-1 text-start">{t('calls')}</th>
                    <th className="py-1 text-start">{t('tokens')}</th>
                    <th className="py-1 text-start">{t('cost')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {u.features.map((f) => (
                    <tr key={f.feature}>
                      <td className="py-1">{t(`features.${f.feature}`)}</td>
                      <td className="py-1">{f.calls}</td>
                      <td className="py-1" dir="ltr">
                        {f.inputTokens.toLocaleString('en')} / {f.outputTokens.toLocaleString('en')}
                      </td>
                      <td className="py-1" dir="ltr">
                        {f.costUsd}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {u.recent.length > 0 && (
            <>
              <h3 className="font-bold">{t('recent')}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className="py-1 text-start">{t('when')}</th>
                      <th className="py-1 text-start">{t('feature')}</th>
                      <th className="py-1 text-start">{t('who')}</th>
                      <th className="py-1 text-start">{t('items')}</th>
                      <th className="py-1 text-start">{t('cost')}</th>
                      <th className="py-1 text-start">{t('result')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {u.recent.map((r) => (
                      <tr key={r.id}>
                        <td className="py-1 whitespace-nowrap">{dateTime.format(new Date(r.createdAt))}</td>
                        <td className="py-1">{t(`features.${r.feature}`)}</td>
                        <td className="py-1">{r.userName ?? '—'}</td>
                        <td className="py-1">{r.items}</td>
                        <td className="py-1" dir="ltr">
                          {r.costUsd}
                        </td>
                        <td className="py-1">
                          <Badge tone={r.outcome === 'ok' ? 'green' : 'red'}>{t(`outcomes.${r.outcome}`)}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
