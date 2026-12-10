'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMe } from '@/lib/me-context';
import { Card } from '@/components/ui';
import { OpenStatusBadge } from '@/components/open-status';
import {
  AlertIcon, BoxIcon, CalendarIcon, ClipboardIcon, ClockIcon, KeyIcon, ReturnIcon, TruckIcon, WalletIcon,
} from '@/components/icons';

// A soft coloured circle per tile, like the speciality icons in the design.
const TINTS = {
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300',
  rose: 'bg-rose-50 text-rose-500 dark:bg-rose-950 dark:text-rose-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300',
  teal: 'bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300',
};
type Tint = keyof typeof TINTS;
const ICONS: Record<string, [typeof BoxIcon, Tint]> = {
  ordersToAccept: [ClipboardIcon, 'blue'],
  ordersWaitingLong: [ClockIcon, 'rose'],
  ordersWaitingCustomer: [ClockIcon, 'amber'],
  ordersToPrepare: [BoxIcon, 'violet'],
  ordersReady: [TruckIcon, 'teal'],
  tripsInProgress: [TruckIcon, 'blue'],
  failedDeliveries: [AlertIcon, 'rose'],
  missingPapers: [ClipboardIcon, 'rose'],
  myTrips: [TruckIcon, 'teal'],
  supplierReturnsWaiting: [ReturnIcon, 'amber'],
  passwordRequests: [KeyIcon, 'violet'],
  returnsToCheck: [ReturnIcon, 'blue'],
  goodsToReturn: [ReturnIcon, 'teal'],
  outOfStock: [AlertIcon, 'rose'],
  nearExpiry: [CalendarIcon, 'amber'],
  expired: [CalendarIcon, 'rose'],
  paymentsWaiting: [WalletIcon, 'blue'],
  tripsToClose: [TruckIcon, 'violet'],
  leftOverReturns: [ReturnIcon, 'amber'],
  unpaidTotal: [WalletIcon, 'teal'],
  overdueTotal: [WalletIcon, 'rose'],
  overdueInvoices: [ClipboardIcon, 'rose'],
  owedToSuppliers: [WalletIcon, 'violet'],
};

type Dash = Record<string, number | string | undefined>;

// OWN-09 and a home screen for every role: what needs attention today. Every number opens its list.
const GROUPS: Array<{ title: 'actions' | 'stock' | 'money'; items: Array<{ key: string; href: string; alert?: boolean }> }> = [
  {
    title: 'actions',
    items: [
      { key: 'ordersToAccept', href: '/app/orders' },
      { key: 'ordersWaitingLong', href: '/app/orders', alert: true },
      { key: 'ordersWaitingCustomer', href: '/app/orders' },
      { key: 'ordersToPrepare', href: '/app/orders' },
      { key: 'ordersReady', href: '/app/delivery' },
      { key: 'tripsInProgress', href: '/app/delivery' },
      { key: 'failedDeliveries', href: '/app/goods-back', alert: true },
      { key: 'missingPapers', href: '/app/delivery', alert: true },
      { key: 'myTrips', href: '/app/my-trips' },
      { key: 'supplierReturnsWaiting', href: '/app/supplier-returns' },
      { key: 'passwordRequests', href: '/app/resets' },
      { key: 'returnsToCheck', href: '/app/returns' },
    ],
  },
  {
    title: 'stock',
    items: [
      { key: 'goodsToReturn', href: '/app/goods-back' },
      { key: 'outOfStock', href: '/app/products', alert: true },
      { key: 'nearExpiry', href: '/app/stock' },
      { key: 'expired', href: '/app/stock', alert: true },
    ],
  },
  {
    title: 'money',
    items: [
      { key: 'paymentsWaiting', href: '/app/payments' },
      { key: 'tripsToClose', href: '/app/delivery' },
      { key: 'leftOverReturns', href: '/app/returns' },
      { key: 'unpaidTotal', href: '/app/invoices' },
      { key: 'overdueTotal', href: '/app/invoices', alert: true },
      { key: 'overdueInvoices', href: '/app/invoices', alert: true },
      { key: 'owedToSuppliers', href: '/app/suppliers' },
    ],
  },
];

export default function HomePage() {
  const { me } = useMe();
  const t = useTranslations('home');
  const tD = useTranslations('dash');
  const tRoles = useTranslations('roles');
  const tNav = useTranslations('nav');
  const staff = me.userType === 'employee';
  const dash = useLoad(() => (staff ? get<Dash>('/dashboard') : Promise.resolve({} as Dash)), [staff]);
  const locale = useLocale();
  const today = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  // How many things in "needs action" are waiting, shown big in the blue card.
  const waiting = GROUPS[0]!.items.reduce((n, i) => n + (typeof dash.data?.[i.key] === 'number' ? (dash.data[i.key] as number) : 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <p className="muted text-sm">{t('hello', { name: me.name })}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{me.wholesaler.name}</h1>
      </div>

      <section className="hero p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm text-blue-100">{t('today')}</div>
            {staff ? (
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold" dir="ltr">{dash.data ? waiting : '–'}</span>
                <span className="text-blue-100">{waiting ? t('needsYou') : t('allClear')}</span>
              </div>
            ) : (
              <p className="mt-1 max-w-sm font-semibold">{t('customerIntro')}</p>
            )}
          </div>
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20">
            <ClipboardIcon className="h-6 w-6" />
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/15 pt-4">
          <span className="hero-chip"><CalendarIcon className="h-4 w-4" /> {today}</span>
          <span className="hero-chip [&_.muted]:text-blue-100 [&_span]:text-white"><OpenStatusBadge status={me.openStatus} /></span>
        </div>
        {!staff && (
          <Link href="/app/catalog" className="btn mt-4 bg-white text-[var(--color-brand)] hover:bg-blue-50">
            {tNav('catalog')}
          </Link>
        )}
      </section>

      {staff && (
        <>
          <p className="muted text-sm">{t('staffIntro', { roles: me.roles.map((r) => tRoles(r)).join('، ') })}</p>
          {GROUPS.map((g) => {
            const items = g.items.filter((i) => dash.data?.[i.key] !== undefined);
            if (!items.length) return null;
            return (
              <section key={g.title} className="space-y-3">
                <h2 className="text-lg font-bold">{tD(g.title)}</h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                  {items.map((i) => {
                    const v = dash.data![i.key]!;
                    const zero = v === 0 || v === '0.00';
                    const hot = i.alert && !zero;
                    const [Icon, tint] = ICONS[i.key] ?? [BoxIcon, 'blue' as Tint];
                    return (
                      <Link key={i.key} href={i.href}>
                        <Card className={`h-full space-y-3 ${hot ? 'border-rose-300 bg-rose-50/40 dark:bg-rose-950/30' : ''}`}>
                          <span className={`grid h-11 w-11 place-items-center rounded-2xl ${TINTS[tint]}`}>
                            <Icon />
                          </span>
                          <div>
                            <div className={`text-2xl font-extrabold ${hot ? 'text-rose-600' : zero ? 'text-slate-300 dark:text-slate-600' : ''}`} dir="ltr">
                              {v}
                            </div>
                            <div className="muted text-sm leading-snug">{tD(i.key)}</div>
                          </div>
                        </Card>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
