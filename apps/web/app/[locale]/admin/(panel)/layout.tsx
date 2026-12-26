'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { ApiError, get, post } from '@/lib/api';
import { ErrorBox, Loading } from '@/components/ui';
import { LanguageSwitch } from '@/components/language-switch';

// The platform owner's panel. Every screen here needs a logged-in administrator.
export default function AdminLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('admin.nav');
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Checked again on every screen change, because the session ends after an hour without use
  useEffect(() => {
    setMenuOpen(false);
    get<{ name: string; email: string }>('/platform/me')
      .then((m) => {
        setMe(m);
        setError(null);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace('/admin/login');
        else setError(e);
      });
  }, [pathname, router]);

  if (!me) return error ? <div className="p-4"><ErrorBox error={error} /></div> : <Loading />;

  const items = [
    { href: '/admin', label: t('dashboard') },
    { href: '/admin/wholesalers', label: t('warehouses') },
    { href: '/admin/pharmacies', label: t('pharmacies') },
    { href: '/admin/products', label: t('products') },
    { href: '/admin/suggestions', label: t('suggestions') },
    { href: '/admin/activity', label: t('activity') },
  ];

  async function logout() {
    await post('/platform/logout').catch(() => {});
    router.replace('/admin/login');
  }

  const nav = (
    <nav className="flex flex-col gap-1">
      {items.map((i) => {
        const active = i.href === '/admin' ? pathname === '/admin' : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`rounded-lg px-3 py-2 ${active ? 'bg-teal-50 font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-100' : 'hover:bg-black/5'}`}
          >
            {i.label}
          </Link>
        );
      })}
      <hr className="my-2 border-[var(--line)]" />
      <button type="button" onClick={logout} className="rounded-lg px-3 py-2 text-start hover:bg-black/5">
        {t('logout')}
      </button>
      <div className="px-3 py-2">
        <LanguageSwitch />
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen md:flex">
      <header className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--card)] px-4 py-3 md:hidden">
        <span className="font-bold text-[var(--color-brand)]">{t('title')}</span>
        <button type="button" className="btn btn-secondary" aria-label={t('menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
          ☰
        </button>
      </header>
      {menuOpen && <div className="border-b border-[var(--line)] bg-[var(--card)] p-3 md:hidden">{nav}</div>}
      <aside className="hidden w-60 shrink-0 border-e border-[var(--line)] bg-[var(--card)] p-4 md:block">
        <div className="mb-4">
          <div className="font-bold text-[var(--color-brand)]">{t('title')}</div>
          <div className="muted text-sm">{me.name}</div>
        </div>
        {nav}
      </aside>
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
