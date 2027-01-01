'use client';

import { useState, type ChangeEvent, type FormEvent, type MouseEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { Icon, type IconName } from '@/components/icon';

// The star that marks a required field. A field without it is optional.
export function Star() {
  return (
    <span aria-hidden className="text-red-600">
      {' *'}
    </span>
  );
}

// Shows what is wrong next to the field, in the language of the page, and moves to the first field that needs work.
// The browser's own message would disappear by itself.
function useProblem() {
  const t = useTranslations('errors');
  const [problem, setProblem] = useState<string>();
  function onInvalid(e: FormEvent<HTMLInputElement | HTMLSelectElement>) {
    e.preventDefault();
    const field = e.currentTarget;
    setProblem(field.validity.valueMissing ? t('required') : field.validationMessage);
    const first = [...(field.form?.elements ?? [])].find((x) => x.matches(':invalid:not(fieldset)'));
    if (first && first !== field) return;
    const closed = field.closest('details');
    if (closed) closed.open = true;
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  }
  return { problem, onInvalid, clear: () => setProblem(undefined) };
}

// For a button that does not send its form by itself: false when a required field is empty, and the field says so
export const isFilled = (e: MouseEvent<HTMLButtonElement>) => e.currentTarget.form?.reportValidity() ?? true;

export function Field({
  label,
  error,
  hint,
  icon,
  onChange,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string; icon?: IconName }) {
  const { problem, onInvalid, clear } = useProblem();
  const message = problem ?? error;
  const input = {
    'aria-invalid': message ? true : undefined,
    onInvalid,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      clear();
      onChange?.(e);
    },
    ...props,
  };
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">
        {label}
        {props.required && <Star />}
      </span>
      {icon ? (
        <span className="field-box">
          <Icon name={icon} size={20} className="muted" />
          <input {...input} />
        </span>
      ) : (
        <input className="field" {...input} />
      )}
      {hint && !message && <span className="text-xs muted">{hint}</span>}
      {message && <span className="text-sm text-red-600">{message}</span>}
    </label>
  );
}

// The same for a list of choices. children are the options.
export function SelectField({ label, error, onChange, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  const { problem, onInvalid, clear } = useProblem();
  const message = problem ?? error;
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">
        {label}
        {props.required && <Star />}
      </span>
      <select
        className="field"
        aria-invalid={message ? true : undefined}
        onInvalid={onInvalid}
        onChange={(e) => {
          clear();
          onChange?.(e);
        }}
        {...props}
      >
        {children}
      </select>
      {message && <span className="text-sm text-red-600">{message}</span>}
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

export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`card p-4 md:p-5 ${className}`}>{children}</div>;
}

// On a phone the top bar already shows the section name, so a section's first page hides this title.
// keep shows it anyway, when it says more than the section name.
export function PageTitle({ children, action, keep = false }: { children: ReactNode; action?: ReactNode; keep?: boolean }) {
  const pathname = usePathname();
  const inTopBar = !keep && /^\/app\/[^/]+$/.test(pathname);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${inTopBar && !action ? 'max-md:contents md:mb-4' : 'mb-4'}`}>
      <h1 className={`text-xl font-bold md:text-2xl ${inTopBar ? 'max-md:sr-only print:not-sr-only' : ''}`}>{children}</h1>
      {action}
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'red' | 'accent' | 'blue' }) {
  const tones = {
    gray: 'bg-[var(--line)] text-[var(--text)]',
    green: 'bg-green-100 text-green-800',
    red: 'bg-red-100 text-red-800',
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
  return ['invalid_phone', 'password_too_short', 'full_name_needed'].includes(code) ? translate(code) : translate('generic');
}
