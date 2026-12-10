'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { ApiError, get, post, type Me } from '@/lib/api';
import { MeContext, hasAnyRole, isOwner } from '@/lib/me-context';
import { Loading, initials } from '@/components/ui';
import { LanguageSwitch } from '@/components/language-switch';
import { BellIcon, BoxIcon, ClipboardIcon, HomeIcon, MenuIcon } from '@/components/icons';

// Every screen after login. Loads who is logged in and shows the menu for their roles (C-64).
// Hidden menu items are only for comfort. The backend checks every request again.
export default function AppLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const reloadMe = useCallback(async () => {
    try {
      const m = await get<Me>('/me');
      if (m.mustChangePassword) return router.replace('/change-password');
      setMe(m);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) router.replace('/');
    }
  }, [router]);

  useEffect(() => {
    void reloadMe();
  }, [reloadMe]);

  // New notifications every 30 seconds (docs/technical/02-api-design.md)
  useEffect(() => {
    if (!me) return;
    const check = () =>
      get<{ unread: number }>('/notifications?limit=1')
        .then((r) => setUnread(r.unread))
        .catch(() => {});
    void check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [me, pathname]);

  useEffect(() => setMenuOpen(false), [pathname]);

  if (!me) return <Loading />;

  const items: Array<{ href: string; label: string; show: boolean; badge?: number }> = [
    { href: '/app', label: t('home'), show: true },
    { href: '/app/catalog', label: t('catalog'), show: me.userType === 'customer' },
    { href: '/app/cart', label: t('cart'), show: me.userType === 'customer' || hasAnyRole(me, 'sales') },
    { href: '/app/orders', label: me.userType === 'customer' ? t('myOrders') : t('orders'), show: me.userType === 'customer' || hasAnyRole(me, 'sales', 'stock_manager', 'delivery_manager', 'accountant') },
    { href: '/app/delivery', label: t('delivery'), show: me.userType === 'employee' && hasAnyRole(me, 'delivery_manager') },
    { href: '/app/my-trips', label: t('myTrips'), show: me.userType === 'employee' && me.roles.includes('delivery') },
    { href: '/app/goods-back', label: t('goodsBack'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/payments', label: t('payments'), show: me.userType === 'employee' && hasAnyRole(me, 'accountant') },
    { href: '/app/invoices', label: t('invoices'), show: me.userType === 'customer' || hasAnyRole(me, 'accountant', 'sales') },
    { href: '/app/balances', label: t('balances'), show: me.userType === 'employee' && hasAnyRole(me, 'accountant', 'sales') },
    { href: '/app/statement', label: t('statement'), show: me.userType === 'customer' },
    { href: '/app/returns', label: t('returns'), show: me.userType === 'customer' || hasAnyRole(me, 'sales', 'stock_manager', 'accountant') },
    { href: '/app/products', label: t('products'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'sales', 'accountant') },
    { href: '/app/stock', label: t('stock'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/lists', label: t('lists'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/extra-fields', label: t('extraFields'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/receipts', label: t('receipts'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/supplier-returns', label: t('supplierReturns'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/suppliers', label: t('suppliers'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/customers', label: t('customers'), show: me.userType === 'employee' && hasAnyRole(me, 'sales', 'accountant', 'delivery_manager') },
    { href: '/app/resets', label: t('resets'), show: me.userType === 'employee' && hasAnyRole(me, 'sales') },
    { href: '/app/activity', label: t('activity'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/reports', label: t('reports'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/employees', label: t('employees'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/settings', label: t('settings'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/profile', label: t('profile'), show: me.userType === 'customer' },
    { href: '/app/notifications', label: t('notifications'), show: true, badge: unread },
  ];

  async function logout() {
    await post('/auth/logout').catch(() => {});
    router.replace(`/login/${me!.wholesaler.loginCode}`);
  }

  const nav = (
    <nav className="flex flex-col gap-1">
      {items
        .filter((i) => i.show)
        .map((i) => {
          const active = i.href === '/app' ? pathname === '/app' : pathname.startsWith(i.href);
          return (
            <Link
              key={i.href}
              href={i.href}
              className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-[0.95rem] transition ${active ? 'bg-[var(--color-brand)] font-semibold text-white shadow-[0_8px_20px_-8px_rgb(37_99_235/0.6)]' : 'text-[var(--text)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand)] dark:hover:bg-blue-950'}`}
            >
              <span>{i.label}</span>
              {!!i.badge && <span className="rounded-full bg-rose-500 px-2 text-xs font-semibold text-white">{i.badge}</span>}
            </Link>
          );
        })}
      <hr className="my-2 border-[var(--line)]" />
      <Link href="/change-password" className="rounded-2xl px-3.5 py-2.5 hover:bg-[var(--color-brand-soft)] dark:hover:bg-blue-950">
        {t('changePassword')}
      </Link>
      <button type="button" onClick={logout} className="rounded-2xl px-3.5 py-2.5 text-start text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950">
        {t('logout')}
      </button>
      <div className="px-3.5 py-2">
        <LanguageSwitch />
      </div>
    </nav>
  );

  // Four quick buttons at the bottom of the phone screen. "More" opens the full menu.
  const isCustomer = me.userType === 'customer';
  const second = isCustomer
    ? { href: '/app/catalog', label: t('catalog'), Icon: BoxIcon }
    : { href: '/app/orders', label: t('orders'), Icon: ClipboardIcon };
  const tabs = [
    { href: '/app', label: t('home'), Icon: HomeIcon },
    second,
    { href: '/app/notifications', label: t('notifications'), Icon: BellIcon },
  ];

  const avatar = (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-sm font-bold text-white shadow-md shadow-blue-500/30">
      {initials(me.name)}
    </span>
  );

  return (
    <MeContext.Provider value={{ me, reloadMe }}>
      <div className="min-h-screen md:flex">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-[var(--bg)]/80 px-4 pb-3 pt-4 backdrop-blur md:hidden">
          <div className="flex min-w-0 items-center gap-3">
            {avatar}
            <div className="min-w-0 leading-tight">
              <div className="muted truncate text-xs">{me.wholesaler.name}</div>
              <div className="truncate font-bold">{me.name}</div>
            </div>
          </div>
          <Link
            href="/app/notifications"
            aria-label={t('notifications')}
            className="relative grid h-11 w-11 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-sm"
          >
            <BellIcon />
            {unread > 0 && (
              <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </Link>
        </header>
        {menuOpen && (
          <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMenuOpen(false)}>
            <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm" />
            <div
              className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-[1.75rem] bg-[var(--card)] p-4 pb-28 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-200" />
              {nav}
            </div>
          </div>
        )}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-e border-[var(--line)] bg-[var(--card)] p-4 md:block">
          <div className="mb-5 flex items-center gap-3 rounded-2xl bg-[var(--color-brand-soft)] p-3 dark:bg-blue-950">
            {avatar}
            <div className="min-w-0">
              <div className="truncate font-bold text-[var(--color-brand)]">{me.wholesaler.name}</div>
              <div className="muted truncate text-sm">{me.name}</div>
            </div>
          </div>
          {nav}
        </aside>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-2 md:p-8">{children}</main>
        <nav className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-between gap-1 rounded-[1.75rem] border border-[var(--line)] bg-[var(--card)]/95 p-2 shadow-[0_12px_32px_-12px_rgb(15_23_42/0.25)] backdrop-blur md:hidden">
          {tabs.map(({ href, label, Icon }) => {
            const active = !menuOpen && (href === '/app' ? pathname === '/app' : pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                className={`flex h-12 items-center justify-center gap-2 rounded-full transition ${active ? 'flex-[1.6] bg-[var(--color-brand)] px-4 font-semibold text-white shadow-[0_8px_20px_-8px_rgb(37_99_235/0.7)]' : 'flex-1 text-slate-400'}`}
              >
                <Icon />
                {active && <span className="truncate text-sm">{label}</span>}
              </Link>
            );
          })}
          <button
            type="button"
            aria-label={t('menu')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={`flex h-12 items-center justify-center gap-2 rounded-full transition ${menuOpen ? 'flex-[1.6] bg-[var(--color-brand)] px-4 font-semibold text-white' : 'flex-1 text-slate-400'}`}
          >
            <MenuIcon />
            {menuOpen && <span className="text-sm">{t('menu')}</span>}
          </button>
        </nav>
      </div>
    </MeContext.Provider>
  );
}
