'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AiUsageReport } from '@cosmo/shared';
import { get, patch } from '@/lib/api';
import { useDateFormat } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Card, ErrorBox, Field, Loading } from './ui';

const dollars = (v: string) => {
  const n = Number(v);
  return n > 0 && n < 0.01 ? '< $0.01' : `$${n.toFixed(2)}`;
};

// Keeps the dollar sign on the left of the number inside Arabic text
const ltr = (s: string) => `\u2066${s}\u2069`;

// OWN-16: the owner decides if AI is used and how much it may cost (C-95)
export function AiSettings() {
  const t = useTranslations('ai');
  const tApp = useTranslations('app');
  const date = useDateFormat();
  const { data, error, reload } = useLoad(() => get<AiUsageReport>('/ai/usage'));
  const [enabled, setEnabled] = useState(false);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.enabled);
    setLimit(data.limitUsd);
  }, [data]);

  const valid = /^\d{1,3}(\.\d{1,2})?$/.test(limit.trim()) && Number(limit) >= 1 && Number(limit) <= 100;

  async function save() {
    setBusy(true);
    setSaved(false);
    setSaveError(null);
    try {
      await patch('/settings', { aiEnabled: enabled, aiMonthlyLimitUsd: limit.trim() });
      await reload();
      setSaved(true);
    } catch (e) {
      setSaveError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold">{t('title')}</h2>
      <p>{t('intro')}</p>
      <div className="space-y-1 rounded-2xl bg-[var(--soft-blue)] p-3 text-sm">
        <h3 className="font-semibold">{t('whatIsSent')}</h3>
        <p>{t('sentHelp')}</p>
        <p>{t('neverSent')}</p>
      </div>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : (
        <>
          {!data.configured && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t('notConfigured')}</p>}
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) void save();
            }}
          >
            <label className="flex min-h-11 items-center gap-3 font-medium">
              <input type="checkbox" role="switch" className="h-5 w-5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              {t('enable')}
            </label>
            <Field label={t('limit')} inputMode="decimal" dir="ltr" value={limit} onChange={(e) => setLimit(e.target.value)} hint={t('limitHelp')} error={valid ? undefined : t('limitError')} />
            <ErrorBox error={saveError} />
            {saved && <p role="status" className="text-sm text-green-700 dark:text-green-300">{tApp('saved')}</p>}
            <button className="btn btn-primary" disabled={busy || !valid}>
              {tApp('save')}
            </button>
          </form>
          <div className="space-y-2">
            <h3 className="font-semibold">{t('usage', { date: date(data.monthStart) })}</h3>
            <p>{t('usedOf', { used: ltr(dollars(data.usedUsd)), limit: ltr(dollars(data.limitUsd)) })}</p>
            <ul className="divide-y divide-[var(--line)] text-sm">
              {data.features.map((f) => (
                <li key={f.feature} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <span className="font-medium">{t(`feature_${f.feature}`)}</span>
                  <span>
                    {t('requests', { n: f.requests })} · <bdi dir="ltr">{dollars(f.costUsd)}</bdi>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </Card>
  );
}
