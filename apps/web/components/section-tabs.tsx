'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Tab } from '@/lib/menu';

// The screens of one link of the menu, side by side
export function SectionTabs({ label, tabs, pathname }: { label: string; tabs: Tab[]; pathname: string }) {
  const t = useTranslations('nav');
  return (
    <nav aria-label={label} className="mb-4 flex gap-1 overflow-x-auto border-b border-[var(--line)] print:hidden">
      {tabs.map((x) => {
        const active = x.href === pathname;
        return (
          <Link
            key={x.href}
            href={x.href}
            aria-current={active ? 'page' : undefined}
            className={`-mb-px flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm whitespace-nowrap ${active ? 'border-brand font-bold text-[var(--brand-text)]' : 'muted border-transparent hover:text-[var(--text)]'}`}
          >
            {t(x.label)}
          </Link>
        );
      })}
    </nav>
  );
}
