'use client';

import type { ReactNode, InputHTMLAttributes } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

export function Field({
  label,
  error,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-[var(--text)]">{label}</span>
      <input className="field" aria-invalid={error ? true : undefined} {...props} />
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
    <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-red-800">
      {message}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card p-4 md:p-5 ${className}`}>{children}</div>;
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)]">{children}</h1>
      {action}
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'red' | 'teal' }) {
  const tones = {
    gray: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-200',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800',
    red: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-800',
    teal: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-800',
  };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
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

// "Ahmed Ali" becomes "AA", for round avatars.
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
