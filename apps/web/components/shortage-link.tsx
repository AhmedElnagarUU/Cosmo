'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Icon } from './icon';

// The way to the shortage list from the catalog and the cart (CUS-17, SAL-06)
export function ShortageLink() {
  const t = useTranslations('shortageList');
  return (
    <Link href="/app/shortage-list" className="card flex items-center gap-3 p-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--soft-peach)]">
        <Icon name="paste" size={24} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t('title')}</span>
        <span className="muted block text-sm">{t('linkHelp')}</span>
      </span>
      <Icon name="arrow" size={20} />
    </Link>
  );
}
