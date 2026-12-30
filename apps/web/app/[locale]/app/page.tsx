'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useCart } from '@/lib/cart';
import { hasAnyRole, isOwner, useMe } from '@/lib/me-context';
import { Card, ErrorBox, Money } from '@/components/ui';
import { Icon, type IconName } from '@/components/icon';
import { OpenStatusBadge } from '@/components/open-status';
import { OrderList, type OrderRow } from '@/components/order-card';
import { ProductCard, type CatalogRow } from '@/components/product-card';

type Dash = Record<string, number | string | undefined>;

// OWN-09 and a home screen for every role: what needs attention today. Every number opens its list.
const GROUPS: Array<{ title: 'actions' | 'stock' | 'money'; items: Array<{ key: string; icon: IconName; href: string; alert?: boolean }> }> = [
  {
    title: 'actions',
    items: [
      { key: 'ordersToAccept', icon: 'list', href: '/app/orders' },
      { key: 'ordersWaitingLong', icon: 'clock', href: '/app/orders', alert: true },
      { key: 'ordersWaitingCustomer', icon: 'users', href: '/app/orders' },
      { key: 'ordersToPrepare', icon: 'box', href: '/app/orders' },
      { key: 'ordersReady', icon: 'truck', href: '/app/delivery' },
      { key: 'tripsInProgress', icon: 'truck', href: '/app/delivery' },
      { key: 'failedDeliveries', icon: 'alert', href: '/app/goods-back', alert: true },
      { key: 'missingPapers', icon: 'invoice', href: '/app/delivery', alert: true },
      { key: 'myTrips', icon: 'truck', href: '/app/my-trips' },
      { key: 'supplierReturnsWaiting', icon: 'undo', href: '/app/supplier-returns' },
      { key: 'passwordRequests', icon: 'key', href: '/app/resets' },
      { key: 'returnsToCheck', icon: 'undo', href: '/app/returns' },
    ],
  },
  {
    title: 'stock',
    items: [
      { key: 'goodsToReturn', icon: 'inbox', href: '/app/goods-back' },
      { key: 'outOfStock', icon: 'alert', href: '/app/products', alert: true },
      { key: 'nearExpiry', icon: 'clock', href: '/app/stock' },
      { key: 'expired', icon: 'alert', href: '/app/stock', alert: true },
    ],
  },
  {
    title: 'money',
    items: [
      { key: 'paymentsWaiting', icon: 'money', href: '/app/payments' },
      { key: 'tripsToClose', icon: 'truck', href: '/app/delivery' },
      { key: 'leftOverReturns', icon: 'undo', href: '/app/returns' },
      { key: 'unpaidTotal', icon: 'invoice', href: '/app/invoices' },
      { key: 'overdueTotal', icon: 'alert', href: '/app/invoices', alert: true },
      { key: 'overdueInvoices', icon: 'alert', href: '/app/invoices', alert: true },
      { key: 'owedToSuppliers', icon: 'shop', href: '/app/suppliers' },
    ],
  },
];

const isZero = (v: number | string) => Number(v) === 0;

export default function HomePage() {
  const { me } = useMe();
  return me.userType === 'employee' ? <StaffHome /> : <CustomerHome />;
}

function SectionTitle({ children, href }: { children: string; href?: string }) {
  const t = useTranslations('home');
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-lg font-bold">{children}</h2>
      {href && (
        <Link href={href} className="muted py-2 text-sm">
          {t('viewAll')}
        </Link>
      )}
    </div>
  );
}

function StaffHome() {
  const { me } = useMe();
  const t = useTranslations('home');
  const tD = useTranslations('dash');
  const tRoles = useTranslations('roles');
  const owner = isOwner(me);
  const seesOrders = hasAnyRole(me, 'sales', 'stock_manager', 'delivery_manager', 'accountant');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const dash = useLoad(() => get<Dash>('/dashboard'));
  const sales = useLoad(() => (owner ? get<{ total: string }>(`/reports/sales?by=day&from=${today}&to=${today}`) : Promise.resolve(null)), [owner]);
  const orders = useLoad(() => (seesOrders ? get<{ items: OrderRow[] }>('/orders?limit=3&sort=newest') : Promise.resolve(null)), [seesOrders]);
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => dash.data?.[i.key] !== undefined) })).filter((g) => g.items.length);
  const waiting = groups.map((g) => ({ ...g, items: g.items.filter((i) => !isZero(dash.data![i.key]!)) })).filter((g) => g.items.length);
  const quiet = groups.flatMap((g) => g.items.filter((i) => isZero(dash.data![i.key]!)));

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="hero">
        <Icon name="chart" size={120} className="absolute -bottom-3 end-2 opacity-15" />
        <h1 className="font-semibold">{t('hello', { name: me.name })}</h1>
        {sales.data ? (
          <>
            <div className="my-1 text-3xl font-bold">
              <Money v={sales.data.total} />
            </div>
            <div className="text-sm opacity-90">{t('salesToday')}</div>
          </>
        ) : (
          <div className="mt-1 text-sm opacity-90">{t('staffIntro', { roles: me.roles.map((r) => tRoles(r)).join('، ') })}</div>
        )}
      </div>
      <Card>
        <OpenStatusBadge status={me.openStatus} />
      </Card>
      <ErrorBox error={dash.error} />
      {dash.data && groups.length > 0 && waiting.length === 0 && <p className="muted py-2 text-center">{t('nothingToDo')}</p>}
      {waiting.map((g) => (
        <section key={g.title} className="space-y-2">
          <SectionTitle>{tD(g.title)}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            {g.items.map((i) => {
              const v = dash.data![i.key]!;
              return (
                <Link key={i.key} href={i.href}>
                  <Card className="h-full">
                    {/* A long amount on a small phone: the icon moves above it */}
                    <div className="flex flex-wrap-reverse items-center justify-between gap-2">
                      <div className={`font-bold ${typeof v === 'string' ? 'text-lg' : 'text-2xl'} ${i.alert ? 'text-red-700' : ''}`}>
                        {typeof v === 'string' ? <Money v={v} /> : v}
                      </div>
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${i.alert ? 'bg-[var(--soft-red)]' : g.title === 'actions' ? 'bg-[var(--soft-peach)]' : 'bg-[var(--soft-blue)]'}`}>
                        <Icon name={i.icon} size={19} />
                      </span>
                    </div>
                    <div className="muted text-sm">{tD(i.key)}</div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      {!!orders.data?.items.length && (
        <section className="space-y-2">
          <SectionTitle href="/app/orders">{t('latestOrders')}</SectionTitle>
          <OrderList orders={orders.data.items} staff />
        </section>
      )}
      {/* Lists with nothing waiting stay small, so the numbers above stand out */}
      {quiet.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quiet.map((i) => (
            <Link key={i.key} href={i.href} className="muted rounded-full border border-[var(--line)] px-3 py-1.5 text-xs">
              {tD(i.key)} · 0
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function CustomerHome() {
  const { me } = useMe();
  const t = useTranslations('home');
  const tC = useTranslations('catalog');
  const tP = useTranslations('products');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const { cart, add } = useCart(me.userId);
  const [q, setQ] = useState('');
  const products = useLoad(() => get<{ items: CatalogRow[] }>('/products?limit=6'));
  const tiles: Array<{ href: string; icon: IconName; label: string }> = [
    { href: '/app/catalog', icon: 'grid', label: tP('all') },
    { href: '/app/catalog?type=medicine', icon: 'pill', label: tP('medicine') },
    { href: '/app/catalog?type=cosmetic', icon: 'bottle', label: tP('cosmetic') },
    { href: '/app/invoices', icon: 'invoice', label: tNav('invoices') },
  ];

  function search(e: FormEvent) {
    e.preventDefault();
    router.push(`/app/catalog?q=${encodeURIComponent(q.trim())}`);
  }

  return (
    <div className="space-y-5 md:space-y-8">
      <form onSubmit={search} role="search" className="relative">
        <Icon name="search" size={20} className="muted absolute start-4 top-1/2 -translate-y-1/2" />
        <input className="field !rounded-full !ps-11" type="search" enterKeyHint="search" aria-label={tC('search')} placeholder={tC('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div className="hero">
        <Icon name="pill" size={150} className="absolute -bottom-6 end-0 opacity-15" />
        <h1 className="text-xl font-bold">{t('hello', { name: me.name })}</h1>
        <p className="mb-3 mt-1 max-w-[15rem] text-sm opacity-90">{t('customerIntro')}</p>
        <Link href="/app/catalog" className="btn btn-accent relative">
          {t('orderNow')} <Icon name="arrow" size={18} />
        </Link>
      </div>
      <Card>
        <OpenStatusBadge status={me.openStatus} />
      </Card>
      <div className="grid grid-cols-4 gap-3 text-center text-xs font-semibold">
        {tiles.map((x, i) => (
          <Link key={x.href} href={x.href} className="space-y-1.5">
            <span className={`card grid h-16 place-items-center ${i === 0 ? '!bg-brand text-white' : ''}`}>
              <Icon name={x.icon} size={27} />
            </span>
            <span className="block">{x.label}</span>
          </Link>
        ))}
      </div>
      <ErrorBox error={products.error} />
      {!!products.data?.items.length && (
        <section className="space-y-2">
          <SectionTitle href="/app/catalog">{tC('title')}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
            {products.data.items.map((p) => (
              <ProductCard key={p.id} product={p} inCart={cart.lines.find((l) => l.productId === p.id)?.quantity ?? 0} onAdd={() => add(p)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
