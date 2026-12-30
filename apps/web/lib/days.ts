import { useLocale, useTranslations } from 'next-intl';

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Puts a list that is newest first under its days
export function byDay<T>(items: T[], at: (x: T) => string): Array<{ day: string; items: T[] }> {
  const out: Array<{ day: string; items: T[] }> = [];
  for (const x of items) {
    const key = dayOf(new Date(at(x)));
    const last = out.at(-1);
    if (last && dayOf(new Date(last.day)) === key) last.items.push(x);
    else out.push({ day: at(x), items: [x] });
  }
  return out;
}

// "Today", "Yesterday", or the date. And the time of the day, or "5 minutes ago" for the last hour.
export function useDayNames() {
  const t = useTranslations('app');
  const locale = useLocale() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  return {
    day(iso: string) {
      const d = new Date(iso);
      const now = new Date();
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      if (dayOf(d) === dayOf(now)) return t('today');
      if (dayOf(d) === dayOf(yesterday)) return t('yesterday');
      return d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
    },
    time(iso: string) {
      const d = new Date(iso);
      const minutes = Math.floor((Date.now() - d.getTime()) / 60_000);
      if (minutes < 1) return t('now');
      if (minutes < 60) return new Intl.RelativeTimeFormat(locale, { numeric: 'always' }).format(-minutes, 'minute');
      return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
    },
  };
}
