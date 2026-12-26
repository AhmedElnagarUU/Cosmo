'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { ApiError, get, post, type Me } from '@/lib/api';
import { MeContext, hasAnyRole, isOwner } from '@/lib/me-context';
import { Loading } from '@/components/ui';
import { Icon, type IconName } from '@/components/icon';
import { useCart } from '@/lib/cart';
import { LanguageSwitch } from '@/components/language-switch';

interface Item {
  href: string;
  icon: IconName;
  group: Group;
  label: string;
  show: boolean;
  badge?: number;
}
type Group = '' | 'sell' | 'stock' | 'money' | 'manage';
const GROUPS = [
  ['', null],
  ['sell', 'groupSell'],
  ['stock', 'groupStock'],
  ['money', 'groupMoney'],
  ['manage', 'groupManage'],
] as const;

// Every screen after login. Loads who is logged in and shows the menu for their roles (C-64).
// Hidden menu items are only for comfort. The backend checks every request again.
export default function AppLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const tShortage = useTranslations('shortageList');
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [toAccept, setToAccept] = useState(0);
  const { cart } = useCart(me?.userId ?? '');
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
    // The number on "Orders" in the bottom bar, for people who accept orders
    if (me.userType === 'employee' && hasAnyRole(me, 'stock_manager')) {
      get<{ ordersToAccept?: number }>('/dashboard')
        .then((d) => setToAccept(d.ordersToAccept ?? 0))
        .catch(() => {});
    }
    void check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [me, pathname]);

  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  if (!me) return <Loading />;

  const items = [
    { href: '/app', icon: 'home', group: '', label: t('home'), show: true },
    { href: '/app/catalog', icon: 'grid', group: '', label: t('catalog'), show: me.userType === 'customer' },
    { href: '/app/cart', icon: 'bag', group: 'sell', label: t('cart'), show: me.userType === 'customer' || hasAnyRole(me, 'sales') },
    { href: '/app/shortage-list', icon: 'paste', group: 'sell', label: tShortage('title'), show: me.userType === 'customer' || hasAnyRole(me, 'sales') },
    { href: '/app/orders', icon: 'list', group: 'sell', label: me.userType === 'customer' ? t('myOrders') : t('orders'), show: me.userType === 'customer' || hasAnyRole(me, 'sales', 'stock_manager', 'delivery_manager', 'accountant') },
    { href: '/app/delivery', icon: 'truck', group: 'sell', label: t('delivery'), show: me.userType === 'employee' && hasAnyRole(me, 'delivery_manager') },
    { href: '/app/my-trips', icon: 'truck', group: 'sell', label: t('myTrips'), show: me.userType === 'employee' && me.roles.includes('delivery') },
    { href: '/app/goods-back', icon: 'inbox', group: 'stock', label: t('goodsBack'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/payments', icon: 'money', group: 'money', label: t('payments'), show: me.userType === 'employee' && hasAnyRole(me, 'accountant') },
    { href: '/app/invoices', icon: 'invoice', group: 'money', label: t('invoices'), show: me.userType === 'customer' || hasAnyRole(me, 'accountant', 'sales') },
    { href: '/app/balances', icon: 'scale', group: 'money', label: t('balances'), show: me.userType === 'employee' && hasAnyRole(me, 'accountant', 'sales') },
    { href: '/app/statement', icon: 'scale', group: 'money', label: t('statement'), show: me.userType === 'customer' },
    { href: '/app/returns', icon: 'undo', group: 'sell', label: t('returns'), show: me.userType === 'customer' || hasAnyRole(me, 'sales', 'stock_manager', 'accountant') },
    { href: '/app/products', icon: 'box', group: 'stock', label: t('products'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'sales', 'accountant') },
    { href: '/app/stock', icon: 'clock', group: 'stock', label: t('stock'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/lists', icon: 'tag', group: 'stock', label: t('lists'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager') },
    { href: '/app/extra-fields', icon: 'sliders', group: 'manage', label: t('extraFields'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/receipts', icon: 'inbox', group: 'stock', label: t('receipts'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/supplier-returns', icon: 'undo', group: 'stock', label: t('supplierReturns'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/suppliers', icon: 'shop', group: 'stock', label: t('suppliers'), show: me.userType === 'employee' && hasAnyRole(me, 'stock_manager', 'accountant') },
    { href: '/app/customers', icon: 'users', group: 'sell', label: t('customers'), show: me.userType === 'employee' && hasAnyRole(me, 'sales', 'accountant', 'delivery_manager') },
    { href: '/app/resets', icon: 'key', group: 'manage', label: t('resets'), show: me.userType === 'employee' && hasAnyRole(me, 'sales') },
    { href: '/app/activity', icon: 'pulse', group: 'manage', label: t('activity'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/reports', icon: 'chart', group: 'money', label: t('reports'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/employees', icon: 'user', group: 'manage', label: t('employees'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/settings', icon: 'gear', group: 'manage', label: t('settings'), show: me.userType === 'employee' && isOwner(me) },
    { href: '/app/profile', icon: 'user', group: '', label: t('profile'), show: me.userType === 'customer' },
    { href: '/app/notifications', icon: 'bell', group: '', label: t('notifications'), show: true, badge: unread },
  ].filter((i) => i.show) as Item[];
  const isActive = (href: string) => (href === '/app' ? pathname === '/app' : pathname === href || pathname.startsWith(href + '/'));
  const current = items.find((i) => i.href !== '/app' && isActive(i.href));

  // The bottom bar on a phone: home, the screens this person uses most, and the rest under "More"
  const customer = me.userType === 'customer';
  const favorites = customer
    ? ['/app/catalog', '/app/cart', '/app/orders', '/app/profile']
    : ['/app/my-trips', ...(me.roles.includes('accountant') ? ['/app/payments'] : []), '/app/orders', '/app/delivery', '/app/products', '/app/customers'];
  const bar = ['/app', ...favorites]
    .map((href) => items.find((i) => i.href === href))
    .filter((i) => i !== undefined)
    .slice(0, customer ? 5 : 4);
  const barBadge: Record<string, number> = { '/app/cart': cart.lines.length, '/app/orders': toAccept };

  async function logout() {
    await post('/auth/logout').catch(() => {});
    router.replace(`/login/${me!.wholesaler.loginCode}`);
  }

  function back() {
    if (window.history.length > 1) router.back();
    else router.push('/app');
  }

  const row = 'flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-2 text-start hover:bg-black/5';
  const nav = (
    <nav className="flex flex-col gap-1">
      {GROUPS.map(([group, title]) => {
        const list = items.filter((i) => i.group === group);
        if (!list.length) return null;
        return (
          <div key={group} className="flex flex-col gap-1">
            {title && !customer && <div className="muted px-3 pt-3 text-xs font-semibold">{t(title)}</div>}
            {list.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                aria-current={isActive(i.href) ? 'page' : undefined}
                className={`${row} ${isActive(i.href) ? '!bg-brand font-semibold text-white' : ''}`}
              >
                <Icon name={i.icon} size={20} />
                <span className="flex-1">{i.label}</span>
                {!!i.badge && <span className="rounded-full bg-accent px-2 text-xs font-bold text-ink">{i.badge}</span>}
              </Link>
            ))}
          </div>
        );
      })}
      <hr className="my-2 border-[var(--line)]" />
      <Link href="/change-password" className={row}>
        <Icon name="key" size={20} />
        {t('changePassword')}
      </Link>
      <button type="button" onClick={logout} className={row}>
        <Icon name="exit" size={20} />
        {t('logout')}
      </button>
      <div className="px-3 py-2">
        <LanguageSwitch />
      </div>
    </nav>
  );

  const barItem = 'flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[0.7rem]';
  return (
    <MeContext.Provider value={{ me, reloadMe }}>
      <div className="min-h-screen md:flex">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-[var(--bg)] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden">
          {pathname === '/app' ? (
            <button type="button" className="btn-icon" aria-label={t('openMenu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" />
            </button>
          ) : (
            <button type="button" className="btn-icon" aria-label={t('back')} onClick={back}>
              <Icon name="chevron" />
            </button>
          )}
          <span className="truncate text-lg font-bold">{current?.label ?? me.wholesaler.name}</span>
          <Link href="/app/notifications" className="btn-icon" aria-label={unread > 0 ? `${t('notifications')} (${unread})` : t('notifications')}>
            <Icon name="bell" />
            {unread > 0 && <span className="count">{unread}</span>}
          </Link>
        </header>
        {menuOpen && (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={t('more')}>
            <button type="button" className="absolute inset-0 bg-black/40" aria-label={t('closeMenu')} onClick={() => setMenuOpen(false)} />
            <div className="absolute inset-y-0 start-0 w-[82%] max-w-xs overflow-y-auto rounded-e-[1.75rem] bg-[var(--card)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{me.wholesaler.name}</div>
                  <div className="muted truncate text-sm">{me.name}</div>
                </div>
                <button type="button" autoFocus className="btn-icon shrink-0" aria-label={t('closeMenu')} onClick={() => setMenuOpen(false)}>
                  <Icon name="close" />
                </button>
              </div>
              {nav}
            </div>
          </div>
        )}
        <aside className="hidden w-64 shrink-0 bg-[var(--card)] p-4 shadow-[var(--shadow)] md:block">
          <div className="mb-4 px-3">
            <div className="text-lg font-bold text-[var(--brand-text)]">{me.wholesaler.name}</div>
            <div className="muted text-sm">{me.name}</div>
          </div>
          {nav}
        </aside>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-32 pt-1 md:p-6">{children}</main>
        <nav className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex rounded-[1.6rem] bg-[var(--card)] px-1 shadow-[0_6px_24px_rgb(27_42_71/0.22)] md:hidden">
          {bar.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={isActive(i.href) ? 'page' : undefined}
              className={`${barItem} ${isActive(i.href) ? 'font-bold text-[var(--brand-text)]' : 'muted'}`}
            >
              <span className="relative">
                <Icon name={i.icon} size={24} className={isActive(i.href) ? 'fill-brand/20' : ''} />
                {!!barBadge[i.href] && <span className="count !-end-3">{barBadge[i.href]}</span>}
              </span>
              <span className="max-w-full truncate">{i.label}</span>
            </Link>
          ))}
          {!customer && (
            <button type="button" className={`${barItem} muted`} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" size={24} />
              {t('more')}
            </button>
          )}
        </nav>
      </div>
    </MeContext.Provider>
  );
}
