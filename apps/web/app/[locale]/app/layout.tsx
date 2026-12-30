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
import { BarLink, NavLink, Shell, barItem, navRow as row } from '@/components/shell';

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

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {GROUPS.map(([group, title]) => {
        const list = items.filter((i) => i.group === group);
        if (!list.length) return null;
        return (
          <div key={group} className="flex flex-col gap-0.5">
            {title && !customer && <div className="muted px-3 pt-4 pb-1 text-xs font-semibold">{t(title)}</div>}
            {list.map((i) => (
              <NavLink key={i.href} href={i.href} icon={i.icon} label={i.label} active={isActive(i.href)} badge={i.badge} />
            ))}
          </div>
        );
      })}
      <hr className="my-2 border-[var(--line)]" />
      <Link href="/change-password" className={row}>
        <Icon name="key" size={19} className="muted" />
        {t('changePassword')}
      </Link>
      <button type="button" onClick={logout} className={row}>
        <Icon name="exit" size={19} className="muted" />
        {t('logout')}
      </button>
      <div className="px-3 py-2">
        <LanguageSwitch />
      </div>
    </nav>
  );

  const bell = (
    <Link href="/app/notifications" className="btn-icon shrink-0" aria-label={unread > 0 ? `${t('notifications')} (${unread})` : t('notifications')}>
      <Icon name="bell" />
      {unread > 0 && <span className="count">{unread}</span>}
    </Link>
  );
  return (
    <MeContext.Provider value={{ me, reloadMe }}>
      <Shell
        title={me.wholesaler.name}
        person={me.name}
        nav={nav}
        crumb={current ? { label: current.label, href: pathname === current.href ? undefined : current.href } : { label: t('home') }}
        actions={bell}
        phoneTop={
          <>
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
              {bell}
            </header>
            {menuOpen && (
              <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={t('more')}>
                <button type="button" className="absolute inset-0 bg-black/40" aria-label={t('closeMenu')} onClick={() => setMenuOpen(false)} />
                <div className="absolute inset-y-0 start-0 w-[82%] max-w-xs overflow-y-auto rounded-e-[1.75rem] bg-[var(--side)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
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
          </>
        }
        phoneBar={
          <>
            {bar.map((i) => (
              <BarLink key={i.href} href={i.href} icon={i.icon} label={i.label} active={isActive(i.href)} badge={barBadge[i.href]} />
            ))}
            {!customer && (
              <button type="button" className={`${barItem} muted`} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
                <Icon name="menu" size={24} />
                {t('more')}
              </button>
            )}
          </>
        }
      >
        {children}
      </Shell>
    </MeContext.Provider>
  );
}
