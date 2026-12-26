'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

// Says that a list is narrowed, and gives the way back to everything
export function FilterNote({ text, href }: { text: string; href: string }) {
  const t = useTranslations('platform');
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--soft-blue)] px-4 py-2 text-sm font-medium">
      <span className="min-w-0 break-words">{text}</span>
      <Link href={href} className="inline-flex min-h-11 items-center underline">
        {t('showAll')}
      </Link>
    </div>
  );
}
