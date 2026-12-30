import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

// The letter C with a plus, as on the app icon
function Mark({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={className}>
      <path d="M60 36a21 21 0 1 0 0 30" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
      <path d="M75 23v18M66 32h18" stroke="#f8c49b" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

// The look of the language button in the corner
export const AUTH_CORNER = 'inline-flex min-h-11 items-center rounded-full border border-current/30 px-4 text-sm font-semibold';

// The pages before login. On a phone: a brand band with the form on a sheet below it.
// On a wide screen: the brand on one side and the form on the other. "top" is the corner, for the language.
export function AuthShell({ children, top }: { children: ReactNode; top?: ReactNode }) {
  const t = useTranslations('login');
  return (
    <main className="relative flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <div className="auth-brand relative overflow-hidden px-6 pt-8 pb-16 text-white lg:flex lg:flex-col lg:justify-between lg:p-14">
        <Mark className="pointer-events-none absolute -end-16 -bottom-24 size-72 opacity-10 lg:-end-40 lg:-bottom-48 lg:size-[44rem]" />
        <div className="relative flex items-center gap-2">
          <Mark className="size-12 lg:size-14" />
          <span className="text-2xl font-bold" dir="ltr">
            Cosmo
          </span>
        </div>
        <p className="relative mt-5 max-w-md text-xl leading-relaxed font-bold text-balance lg:mt-0 lg:text-4xl lg:leading-snug">{t('tagline')}</p>
      </div>
      {top && <div className="absolute end-5 top-9 z-10 text-white lg:end-10 lg:top-10 lg:text-[var(--brand-text)]">{top}</div>}
      <div className="relative -mt-8 flex flex-1 flex-col rounded-t-[2rem] bg-[var(--card)] px-6 pt-8 pb-10 lg:mt-0 lg:justify-center lg:rounded-none lg:px-14 lg:py-24">
        <div className="mx-auto w-full max-w-sm">{children}</div>
      </div>
    </main>
  );
}
