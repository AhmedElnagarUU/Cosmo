'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { CURRENT_STATUSES } from '@cosmo/shared';
import { Link, useRouter } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useDateFormat } from '@/lib/catalog';
import { useMe } from '@/lib/me-context';
import { START, TODO, TODO_SHORT, type StartKey, type TodoKey } from '@/lib/todo';
import { useFresh } from '@/lib/use-fresh';
import { useLoad } from '@/lib/use-load';
import { Card, ErrorBox, Loading, Money } from '@/components/ui';
import { Icon } from '@/components/icon';
import { OpenStatusBadge } from '@/components/open-status';
import type { OrderRow } from '@/components/order-card';
import { OrderStatusBadge } from '@/components/order-status';

export default function HomePage() {
  const { me } = useMe();
  return me.userType === 'employee' ? <StaffHome /> : <CustomerHome />;
}

function Hello() {
  const { me } = useMe();
  const t = useTranslations('home');
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h1 className="text-xl font-bold">{t('hello', { name: me.name })}</h1>
      <OpenStatusBadge status={me.openStatus} />
    </div>
  );
}

interface Home {
  todo: Array<{ key: TodoKey; count: number }>;
  start?: Record<StartKey, boolean> | null;
  today?: { date: string; sales: string; unpaid: string };
}

// HOME-01, OWN-09: one short list of the work that waits, the most urgent first
function StaffHome() {
  const t = useTranslations('home');
  const tTodo = useTranslations('todo');
  const { data, error, reload } = useLoad(() => get<Home>('/dashboard'));
  useFresh(reload);
  const [all, setAll] = useState(false);
  const lines = data?.todo.filter((l) => l.key in TODO) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Hello />
      <ErrorBox error={error} />
      {data?.start && <Start done={data.start} />}
      {!data ? (
        !error && <Loading />
      ) : lines.length === 0 ? data.start ? null : (
        <div className="card space-y-2 p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-green-100 text-green-800">
            <Icon name="check" size={28} />
          </span>
          <h2 className="text-lg font-bold">{t('allDone')}</h2>
          <p className="muted text-sm">{t('allDoneHelp')}</p>
        </div>
      ) : (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">{t('doNow')}</h2>
          <ul className="card divide-y divide-[var(--line)] overflow-hidden">
            {(all ? lines : lines.slice(0, TODO_SHORT)).map(({ key, count }) => {
              const { href, icon, problem } = { problem: false, ...TODO[key] };
              return (
                <li key={key}>
                  <Link href={href} className="flex min-h-16 items-center gap-3 p-3 hover:bg-[var(--hover)]">
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${problem ? 'bg-[var(--soft-red)] text-red-800' : 'bg-[var(--soft-peach)]'}`}>
                      <Icon name={icon} size={22} />
                    </span>
                    <span className={`min-w-0 flex-1 font-semibold break-words ${problem ? 'text-red-700' : ''}`}>{tTodo(key, { n: count })}</span>
                    <Icon name="chevron" size={18} className="muted shrink-0 ltr:rotate-180" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {!all && lines.length > TODO_SHORT && (
            <button type="button" className="btn btn-secondary w-full" onClick={() => setAll(true)}>
              {t('showAll', { n: lines.length })}
            </button>
          )}
        </section>
      )}
      {data?.today && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">{t('today')}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Amount href={`/app/reports?from=${data.today.date}`} label={t('salesToday')} value={data.today.sales} />
            <Amount href="/app/invoices?tab=open" label={t('customersOwe')} value={data.today.unpaid} />
          </div>
        </section>
      )}
    </div>
  );
}

// OWN-19: stays until the first order
function Start({ done }: { done: Record<StartKey, boolean> }) {
  const t = useTranslations('start');
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold">{t('title')}</h2>
      <p className="muted text-sm">{t('help')}</p>
      <ol className="card divide-y divide-[var(--line)] overflow-hidden">
        {(Object.keys(START) as StartKey[]).map((key) => (
          <li key={key}>
            <Link href={START[key].href} className="flex min-h-16 items-center gap-3 p-3 hover:bg-[var(--hover)]">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${done[key] ? 'bg-green-100 text-green-800' : 'bg-[var(--soft-peach)]'}`}>
                <Icon name={done[key] ? 'check' : START[key].icon} size={22} />
              </span>
              <span className={`min-w-0 flex-1 font-semibold ${done[key] ? 'muted' : ''}`}>
                {t(key)}
                {done[key] && <span className="sr-only"> ({t('done')})</span>}
              </span>
              <Icon name="chevron" size={18} className="muted shrink-0 ltr:rotate-180" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Amount({ href, label, value }: { href: string; label: string; value: string }) {
  return (
    <Link href={href}>
      <Card className="h-full">
        <div className="muted text-sm">{label}</div>
        <div className="text-lg font-bold">
          <Money v={value} />
        </div>
      </Card>
    </Link>
  );
}

// How far an order is: sent, accepted, prepared, on the way
const STEP: Record<string, number> = { placed: 1, waiting_for_customer: 2, accepted: 2, preparing: 2, ready: 3, out_for_delivery: 4, delivery_failed: 3 };

// CUS-18: a pharmacy comes to order again, or to ask "where is my order?"
function CustomerHome() {
  const t = useTranslations('home');
  const tC = useTranslations('catalog');
  const router = useRouter();
  const [q, setQ] = useState('');
  const orders = useLoad(() => get<{ items: OrderRow[]; total: number }>(`/orders?status=${CURRENT_STATUSES.join()}&limit=50`));
  const money = useLoad(() => get<{ balance: string; overdue: string }>('/my/statement'));
  useFresh(orders.reload);
  // An order that waits for the pharmacy's answer comes first, then the newest
  const order = orders.data?.items.find((o) => o.status === 'waiting_for_customer') ?? orders.data?.items[0];
  const owes = money.data && Number(money.data.balance) !== 0 ? money.data : null;

  function search(e: FormEvent) {
    e.preventDefault();
    router.push(`/app/catalog?q=${encodeURIComponent(q.trim())}`);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Hello />
      <form onSubmit={search} role="search" className="relative">
        <Icon name="search" size={20} className="muted absolute start-4 top-1/2 -translate-y-1/2" />
        <input className="field !rounded-full !ps-11" type="search" enterKeyHint="search" aria-label={tC('search')} placeholder={tC('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <ErrorBox error={orders.error ?? money.error} />
      {order && <CurrentOrder order={order} total={orders.data!.total} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/app/shortage-list" className="btn btn-primary min-h-20 !justify-start gap-3 !rounded-2xl px-5 text-start">
          <Icon name="paste" size={28} className="shrink-0" />
          {t('fromList')}
        </Link>
        <Link href="/app/catalog" className="btn btn-secondary min-h-20 !justify-start gap-3 !rounded-2xl px-5 text-start">
          <Icon name="grid" size={28} className="shrink-0" />
          {t('seeProducts')}
        </Link>
      </div>
      {owes && (
        <Link href="/app/statement" className="block">
          <Card className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">{owes.balance.startsWith('-') ? t('myCredit') : t('iOwe')}</span>
              {owes.overdue !== '0.00' && (
                <span className="block text-sm text-red-700">
                  {t('overdue')}: <Money v={owes.overdue} />
                </span>
              )}
            </span>
            <b className="text-lg">
              <Money v={owes.balance.replace('-', '')} />
            </b>
          </Card>
        </Link>
      )}
    </div>
  );
}

function CurrentOrder({ order: o, total }: { order: OrderRow; total: number }) {
  const t = useTranslations('home');
  const fmt = useDateFormat();
  const asks = o.status === 'waiting_for_customer';
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{t('myOrderNow')}</h2>
        {total > 1 && (
          <Link href="/app/orders?tab=now" className="py-2 text-sm font-semibold text-[var(--brand-text)] underline underline-offset-4">
            {t('allCurrent', { n: total })}
          </Link>
        )}
      </div>
      <Link href={`/app/orders/${o.id}`} className="block">
        <Card className={`space-y-3 ${asks ? '!border-red-700' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <bdi dir="ltr" className="font-semibold">
              {o.orderNumber}
            </bdi>
            <OrderStatusBadge status={o.status} staff={false} />
          </div>
          <div aria-hidden className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`h-2 rounded-full ${n <= (STEP[o.status] ?? 0) ? 'bg-brand' : 'bg-[var(--line)]'}`} />
            ))}
          </div>
          {asks && <p className="font-semibold text-red-700">{t('answerNeeded')}</p>}
          <div className="muted flex justify-between gap-2 text-sm">
            <span>{fmt(o.placedAt, true)}</span>
            <b className="text-[var(--text)]">
              <Money v={o.total} />
            </b>
          </div>
        </Card>
      </Link>
    </section>
  );
}
