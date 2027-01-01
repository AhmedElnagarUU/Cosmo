'use client';

import { useTranslations } from 'next-intl';
import { useDateFormat } from '@/lib/catalog';
import { Badge } from './ui';

// C-122: told before ordering, so it is not a surprise at the door
export function NearExpiry({ date }: { date: string | null | undefined }) {
  const t = useTranslations('catalog');
  const fmt = useDateFormat();
  return date ? <Badge tone="accent">{t('nearestExpiry', { date: fmt(date) })}</Badge> : null;
}
