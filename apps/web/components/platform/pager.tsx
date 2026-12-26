'use client';

import { useTranslations } from 'next-intl';

export const PAGE_SIZE = 20;

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const t = useTranslations('platform');
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1 && page === 1) return null;
  const go = (p: number) => {
    onPage(p);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => go(page - 1)}>
        {t('previous')}
      </button>
      <span className="muted text-sm">{t('page', { page, pages })}</span>
      <button type="button" className="btn btn-secondary" disabled={page >= pages} onClick={() => go(page + 1)}>
        {t('next')}
      </button>
    </div>
  );
}
