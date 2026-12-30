'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { platformGet, platformPost, PlatformContext, type PlatformMe } from '@/lib/platform';
import { ErrorBox, Loading } from '@/components/ui';
import { Icon, type IconName } from '@/components/icon';
import { LanguageSwitch } from '@/components/language-switch';
import { BarLink, NavLink, Shell, navRow as row } from '@/components/shell';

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

  const current = items.find((i) => isActive(i.href));
  return (
    <PlatformContext.Provider value={{ me, reload }}>
      <Shell
        title={t('title')}
        person={me.name}
        crumb={current && { label: t(current.label), href: pathname === current.href ? undefined : current.href }}
        nav={
          <nav className="flex flex-col gap-0.5">
            {items.map((i) => (
              <NavLink key={i.href} href={i.href} icon={i.icon} label={t(i.label)} active={isActive(i.href)} />
            ))}
            <hr className="my-2 border-[var(--line)]" />
            <button type="button" onClick={logout} className={row}>
              <Icon name="exit" size={19} className="muted" />
              {t('logout')}
            </button>
            <div className="px-3 py-2">
              <LanguageSwitch />
            </div>
          </nav>
        }
        phoneTop={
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
        }
        phoneBar={
          items.length > 0 &&
          items
            .filter((i) => i.onPhone !== false)
            .map((i) => (
              // The log is opened from the account page on a phone
              <BarLink
                key={i.href}
                href={i.href}
                icon={i.icon}
                label={t(i.label)}
                active={isActive(i.href) || (i.label === 'account' && pathname === '/platform/activity')}
                current={isActive(i.href)}
              />
            ))
        }
      >
        {children}
      </Shell>
    </PlatformContext.Provider>
  );
}
