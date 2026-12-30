'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { byDay, useDayNames } from '@/lib/days';
import { linkTo } from '@/lib/links';
import { useMe } from '@/lib/me-context';
import { usePages } from '@/lib/use-pages';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { Icon, type IconName } from '@/components/icon';

interface Note {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

// The picture and the color say what kind of news it is, before reading:
// red is a problem, peach needs an answer or work, green went well, blue is only news
const LOOK: Record<string, [IconName, 'red' | 'peach' | 'green' | 'blue']> = {
  order_placed: ['list', 'peach'],
  order_needs_answer: ['alert', 'peach'],
  order_waiting_long: ['clock', 'red'],
  order_problem: ['alert', 'red'],
  order_problem_solved: ['check', 'green'],
  order_accepted: ['check', 'green'],
  order_change_accepted: ['check', 'green'],
  order_changed: ['list', 'blue'],
  order_ready: ['box', 'peach'],
  order_delivered: ['check', 'green'],
  order_rejected: ['close', 'red'],
  order_cancelled: ['close', 'red'],
  trip_assigned: ['truck', 'peach'],
  delivery_failed: ['truck', 'red'],
  payment_rejected: ['money', 'red'],
  refund_paid: ['money', 'blue'],
  return_expected: ['undo', 'peach'],
  return_completed: ['undo', 'green'],
  supplier_return_confirmed: ['undo', 'blue'],
  stock_adjusted: ['box', 'blue'],
  stock_damaged: ['box', 'red'],
  password_reset_requested: ['key', 'peach'],
  login_locked: ['lock', 'red'],
};
const COLORS = {
  red: 'bg-[var(--soft-red)] text-red-800',
  peach: 'bg-[var(--soft-peach)]',
  green: 'bg-green-100 text-green-800',
  blue: 'bg-[var(--soft-blue)]',
};

// Notifications inside the app (C-46). A tap opens what the message is about.
export default function NotificationsPage() {
  const t = useTranslations('notifications');
  const { me, reloadCounts } = useMe();
  const router = useRouter();
  const names = useDayNames();
  const [onlyNew, setOnlyNew] = useState(false);
  const { data, error, reload, showMore } = usePages<{ items: Note[]; unread: number }>('/notifications', onlyNew ? 'unread=1' : '');
  const [actionError, setActionError] = useState<unknown>(null);

  async function open(n: Note, to: string | null) {
    try {
      if (!n.readAt) await post(`/notifications/${n.id}/read`);
      if (to) return router.push(to);
      await reload();
      reloadCounts();
    } catch (e) {
      setActionError(e);
    }
  }
  async function readAll() {
    try {
      await post('/notifications/read-all');
      await reload();
      reloadCounts();
    } catch (e) {
      setActionError(e);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" className="chip" aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>
            {t('all')}
          </button>
          <button type="button" className="chip" aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>
            {t('new')}
            {!!data?.unread && ` (${data.unread})`}
          </button>
        </div>
        {!!data?.unread && (
          <button type="button" className="min-h-11 px-1 text-sm font-semibold text-[var(--brand-text)] underline underline-offset-4" onClick={readAll}>
            {t('markAll')}
          </button>
        )}
      </div>
      <ErrorBox error={error ?? actionError} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <div className="muted space-y-2 py-10 text-center">
          <Icon name="bell" size={40} className="mx-auto opacity-50" />
          <p>{onlyNew ? t('noneNew') : t('none')}</p>
        </div>
      ) : (
        byDay(data.items, (n) => n.createdAt).map((d) => (
          <section key={d.day} className="space-y-2">
            <h2 className="muted text-sm font-semibold">{names.day(d.day)}</h2>
            <ul className="card divide-y divide-[var(--line)] overflow-hidden">
              {d.items.map((n) => {
                const [icon, color] = LOOK[n.type] ?? ['bell', 'blue'];
                const to = linkTo(me, n.entityType, n.entityId);
                return (
                  <li key={n.id}>
                    <button type="button" className={`flex w-full items-start gap-3 p-4 text-start hover:bg-[var(--hover)] ${n.readAt ? '' : 'bg-[var(--soft-peach)]/30'}`} onClick={() => open(n, to)}>
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${COLORS[color]}`}>
                        <Icon name={icon} size={22} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block leading-snug break-words ${n.readAt ? '' : 'font-bold'}`}>
                          {!n.readAt && (
                            <>
                              <span aria-hidden className="me-2 inline-block h-2.5 w-2.5 rounded-full bg-[#d9702b]" />
                              <span className="sr-only">{t('new')}: </span>
                            </>
                          )}
                          {n.title}
                        </span>
                        {n.body && <span className="mt-0.5 block text-sm break-words">{n.body}</span>}
                        <span className="muted mt-1 block text-xs">{names.time(n.createdAt)}</span>
                      </span>
                      {to && <Icon name="chevron" size={18} className="muted mt-3 shrink-0 ltr:rotate-180" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {data?.more && (
        <button type="button" className="btn btn-secondary w-full" onClick={showMore}>
          {t('more')}
        </button>
      )}
    </div>
  );
}
