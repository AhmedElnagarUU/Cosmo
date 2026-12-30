'use client';

import { useTranslations } from 'next-intl';
import { BOXES, sortBoxes, type Box } from '@cosmo/shared';
import { BOX_ICONS, QUICK_STARTS, staffMenu } from '@/lib/menu';
import { Icon } from '@/components/icon';
import { Star } from '@/components/ui';

// BOX-01: the owner chooses the parts of the work. One person can have several (C-31).
export function BoxPicker({ value, onChange, name, missing }: { value: readonly Box[]; onChange: (boxes: Box[]) => void; name: string; missing?: boolean }) {
  const t = useTranslations('boxes');
  const tNav = useTranslations('nav');
  const has = (b: Box) => value.includes(b);
  const sees = staffMenu({ isOwner: false, boxes: value }).filter((i) => i.href !== '/app');

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">
        {t('title')}
        <Star />
      </legend>
      <div className="space-y-1">
        <span className="muted text-sm">{t('quickStart')}</span>
        <div className="flex flex-wrap gap-2">
          {QUICK_STARTS.map(([key, boxes]) => (
            <button key={key} type="button" className="chip" onClick={() => onChange(sortBoxes([...value, ...boxes]))}>
              {t(`quick_${key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {BOXES.map((b) => (
          <label
            key={b}
            className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${has(b) ? 'border-[var(--color-brand)] bg-[var(--soft-blue)]' : 'border-[var(--line)]'}`}
          >
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${has(b) ? 'bg-brand text-white' : 'bg-[var(--soft-blue)]'}`}>
              <Icon name={BOX_ICONS[b]} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t(b)}</span>
              <span className="muted block text-sm">{t(`${b}_help`)}</span>
            </span>
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={has(b)} onChange={(e) => onChange(e.target.checked ? sortBoxes([...value, b]) : value.filter((x) => x !== b))} />
          </label>
        ))}
      </div>
      {missing && (
        <p role="alert" className="text-sm text-red-700">
          {t('chooseOne')}
        </p>
      )}
      {has('my_deliveries') && has('money') && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t('cashWarning')}</p>}
      {sees.length > 0 && (
        <p className="rounded-2xl border border-[var(--line)] p-3 text-sm">
          <b>{name.trim() ? t('willSee', { name: name.trim() }) : t('willSeeNoName')}</b> {sees.map((i) => tNav(i.label)).join(t('comma'))}
        </p>
      )}
    </fieldset>
  );
}
