'use client';

import { useTranslations } from 'next-intl';
import { EXPIRED_RETURN_WARN_DAYS } from '@cosmo/shared';
import { useDateFormat } from '@/lib/catalog';

// C-114: the last day to collect expired goods from the pharmacy. Red when it is close, or late.
export function CollectBy({ date }: { date?: string | null }) {
  const t = useTranslations('returns');
  const fmt = useDateFormat();
  if (!date) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const left = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return (
    <div className={`text-sm font-semibold ${left <= EXPIRED_RETURN_WARN_DAYS ? 'text-red-700' : ''}`}>
      {t('collectBy', { date: fmt(date) })}
      {left < 0 && ` · ${t('collectLate')}`}
    </div>
  );
}
