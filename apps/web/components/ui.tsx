'use client';

import type { ReactNode, InputHTMLAttributes } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { Icon, type IconName } from '@/components/icon';

export function Field({
  label,
  error,
  hint,
  icon,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string; icon?: IconName }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {icon ? (
        <span className="field-box">
          <Icon name={icon} size={20} className="muted" />
          <input aria-invalid={error ? true : undefined} {...props} />
        </span>
      ) : (
        <input className="field" aria-invalid={error ? true : undefined} {...props} />
      )}
      {hint && !error && <span className="text-xs muted">{hint}</span>}
      {error && <span className="text-sm text-red-600">{error}</span>}
    </label>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  const t = useTranslations('app');
  if (!error) return null;
  const message = error instanceof ApiError ? error.message : t('error');
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card p-4 ${className}`}>{children}</div>;
}

// On a phone the top bar already shows the section name, so a section's first page hides this title.
// keep shows it anyway, when it says more than the section name.
export function PageTitle({ children, action, keep = false }: { children: ReactNode; action?: ReactNode; keep?: boolean }) {
  const pathname = usePathname();
  const inTopBar = !keep && /^\/app\/[^/]+$/.test(pathname);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${inTopBar && !action ? 'max-md:contents md:mb-4' : 'mb-4'}`}>
      <h1 className={`text-xl font-bold ${inTopBar ? 'max-md:sr-only print:not-sr-only' : ''}`}>{children}</h1>
      {action}
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'red' | 'accent' | 'blue' }) {
  const tones = {
    gray: 'bg-[var(--line)] text-[var(--text)]',
    green: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
    red: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100',
    accent: 'bg-[var(--soft-peach)] text-[var(--text)]',
    blue: 'bg-[var(--soft-blue)] text-[var(--text)]',
  };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

// An amount in Egyptian pounds. The number keeps its own direction, so a minus sign stays on the left.
export function Money({ v, minus = false }: { v: string | number; minus?: boolean }) {
  const ar = useLocale() === 'ar';
  const number = <bdi dir="ltr">{minus ? `−${v}` : v}</bdi>;
  return <span className="whitespace-nowrap">{ar ? <>{number} ج.م</> : <>EGP {number}</>}</span>;
}

// Short details with dots between them. Each part is isolated, so "500 mg · 20 قرص" is never mixed up in Arabic.
export function Meta({ items }: { items: Array<string | null | undefined | false> }) {
  return items
    .filter((x): x is string => !!x)
    .map((x, i) => (
      <span key={i}>
        {i > 0 && ' · '}
        <bdi>{x}</bdi>
      </span>
    ));
}

export function Loading() {
  const t = useTranslations('app');
  return <p className="muted py-6 text-center">{t('loading')}</p>;
}

// Field errors come back from the backend with codes, for example "invalid_phone".
// translate is useTranslations('errors').
export function fieldError(err: unknown, name: string, translate: (key: string) => string): string | undefined {
  if (!(err instanceof ApiError)) return undefined;
  const code = err.fields[name];
  if (!code) return undefined;
  return ['invalid_phone', 'password_too_short'].includes(code) ? translate(code) : translate('generic');
}
