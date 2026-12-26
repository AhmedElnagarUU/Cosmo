'use client';

import { useTranslations } from 'next-intl';

// One cart is for one customer. Asks before another customer's products are removed from it.
export function CartConflict({ current, next, onEmpty, onKeep }: { current?: string; next: string; onEmpty: () => void; onKeep: () => void }) {
  const t = useTranslations('shortageList');
  return (
    <div role="alert" className="space-y-3 rounded-2xl bg-[var(--soft-peach)] p-3">
      <p className="font-semibold">{current ? t('otherCart', { name: current }) : t('otherCartUnknown')}</p>
      <p className="text-sm">{t('otherCartHelp', { name: next })}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={onEmpty}>
          {t('emptyCart')}
        </button>
        <button type="button" className="btn btn-secondary flex-1" onClick={onKeep}>
          {t('keepCart')}
        </button>
      </div>
    </div>
  );
}
