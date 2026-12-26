'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { platformGet, platformPost, PlatformContext, type PlatformMe } from '@/lib/platform';
import { ErrorBox, Loading } from '@/components/ui';
import { Icon, type IconName } from '@/components/icon';
import { LanguageSwitch } from '@/components/language-switch';

type Label = 'wholesalers' | 'pharmacies' | 'products' | 'suggestions' | 'log' | 'account';
// onPhone: false keeps the item out of the bottom bar, which has room for five
const ITEMS: { href: string; icon: IconName; label: Label; onPhone?: false }[] = [
  { href: '/platform', icon: 'shop', label: 'wholesalers' },
  { href: '/platform/pharmacies', icon: 'users', label: 'pharmacies' },
  { href: '/platform/products', icon: 'box', label: 'products' },
  { href: '/platform/suggestions', icon: 'tag', label: 'suggestions' },
  { href: '/platform/activity', icon: 'pulse', label: 'log', onPhone: false },
  { href: '/platform/profile', icon: 'user', label: 'account' },
];

// Every screen of the panel after login. The backend checks the session again on every request.
export default function PanelLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('platform');
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<PlatformMe | null>(null);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      setMe(await platformGet<PlatformMe>('/me'));
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  // A temporary password must be changed before anything else
  const locked = me?.mustChangePassword === true;
  useEffect(() => {
    if (locked && pathname !== '/platform/profile') router.replace('/platform/profile');
  }, [locked, pathname, router]);

  if (!me && error) return <div className="mx-auto max-w-md p-4"><ErrorBox error={error} /></div>;
  if (!me || (locked && pathname !== '/platform/profile')) return <Loading />;

  const isActive = (href: string) => pathname === href || (href === '/platform' && pathname.startsWith('/platform/wholesalers/'));
  const items = locked ? [] : ITEMS;
  const inside = pathname.startsWith('/platform/wholesalers/');

  async function logout() {
    await platformPost('/logout').catch(() => {});
    router.replace('/platform/login');
  }

  const row = 'flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-2 text-start hover:bg-black/5';
  return (
    <PlatformContext.Provider value={{ me, reload }}>
      <div className="min-h-screen md:flex">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-[var(--bg)] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden">
          {inside ? (
            <Link href="/platform" className="btn-icon shrink-0" aria-label={t('wholesalers')}>
              <Icon name="chevron" />
            </Link>
          ) : (
            <span className="w-11 shrink-0" />
          )}
          <span className="truncate text-lg font-bold">{t('title')}</span>
          <button type="button" className="btn-icon shrink-0" aria-label={t('logout')} onClick={logout}>
            <Icon name="exit" />
          </button>
        </header>
        <aside className="hidden w-64 shrink-0 bg-[var(--card)] p-4 shadow-[var(--shadow)] md:block">
          <div className="mb-4 px-3">
            <div className="text-lg font-bold text-[var(--brand-text)]">{t('title')}</div>
            <div className="muted truncate text-sm">{me.name}</div>
          </div>
          <nav className="flex flex-col gap-1">
            {items.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                aria-current={isActive(i.href) ? 'page' : undefined}
                className={`${row} ${isActive(i.href) ? '!bg-brand font-semibold text-white' : ''}`}
              >
                <Icon name={i.icon} size={20} />
                {t(i.label)}
              </Link>
            ))}
            <hr className="my-2 border-[var(--line)]" />
            <button type="button" onClick={logout} className={row}>
              <Icon name="exit" size={20} />
              {t('logout')}
            </button>
            <div className="px-3 py-2">
              <LanguageSwitch />
            </div>
          </nav>
        </aside>
        <main className="mx-auto w-full min-w-0 max-w-4xl flex-1 px-4 pb-32 pt-1 md:p-6">{children}</main>
        {items.length > 0 && (
          <nav className="fixed inset-x-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex rounded-[1.6rem] bg-[var(--card)] px-0.5 shadow-[0_6px_24px_rgb(27_42_71/0.22)] md:hidden">
            {items
              .filter((i) => i.onPhone !== false)
              .map((i) => {
                // The log is opened from the account page on a phone
                const active = isActive(i.href) || (i.label === 'account' && pathname === '/platform/activity');
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    aria-current={isActive(i.href) ? 'page' : undefined}
                    className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[0.65rem] ${active ? 'font-bold text-[var(--brand-text)]' : 'muted'}`}
                  >
                    <Icon name={i.icon} size={24} className={active ? 'fill-brand/20' : ''} />
                    <span className="max-w-full truncate">{t(i.label)}</span>
                  </Link>
                );
              })}
          </nav>
        )}
      </div>
    </PlatformContext.Provider>
  );
}
