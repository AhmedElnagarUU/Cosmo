'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { del, get, patch, post, put } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { summary, toDays, toWeek, WEEK, type Day, type Week } from '@/lib/working-hours';
import { Card, ErrorBox, Field, Loading, Money, PageTitle } from '@/components/ui';
import { Icon } from '@/components/icon';
import { OpenStatusBadge } from '@/components/open-status';

interface ClosedDay {
  id: string;
  closedOn: string;
  note: string | null;
}
type Line = 'hours' | 'closed' | 'minimum';

// One setting: its name and its value now. A tap opens it.
function Setting({ title, value, open, onToggle, children }: { title: string; value: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Card className="!p-0">
      <button type="button" aria-expanded={open} className="flex w-full items-center justify-between gap-3 p-4 text-start" onClick={onToggle}>
        <span className="min-w-0">
          <span className="block font-bold">{title}</span>
          <span className="muted block text-sm">{value}</span>
        </span>
        <Icon name="chevron" size={20} className={`muted shrink-0 transition-transform ${open ? 'rotate-90 rtl:-rotate-90' : '-rotate-90 rtl:rotate-90'}`} />
      </button>
      {open && <div className="space-y-4 border-t border-[var(--line)] p-4">{children}</div>}
    </Card>
  );
}

// OWN-02: the only settings are the working hours, the closed days (C-37), and the minimum order (C-40)
export default function SettingsPage() {
  const t = useTranslations('settings');
  const tApp = useTranslations('app');
  const tDays = useTranslations('days');
  const fmt = useDateFormat();
  const { me, reloadMe } = useMe();

  const settings = useLoad(() => get<{ minimumOrderValue: string | null }>('/settings'));
  const hours = useLoad(() => get<{ days: Day[] }>('/settings/working-hours'));
  const closed = useLoad(() => get<{ items: ClosedDay[] }>('/settings/closed-days'));

  const [open, setOpen] = useState<Line | null>(null);
  const [week, setWeek] = useState<Week>(toWeek([]));
  const [minimum, setMinimum] = useState('');
  const [newClosed, setNewClosed] = useState({ closedOn: '', note: '' });
  const [message, setMessage] = useState<{ line: Line; error?: unknown } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings.data) setMinimum(settings.data.minimumOrderValue ?? '');
  }, [settings.data]);
  useEffect(() => {
    if (hours.data) setWeek(toWeek(hours.data.days));
  }, [hours.data]);

  async function run(line: Line, fn: () => Promise<unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      await reloadMe();
      setMessage({ line });
    } catch (error) {
      setMessage({ line, error });
    } finally {
      setBusy(false);
    }
  }
  const line = (name: Line) => ({
    open: open === name,
    onToggle: () => {
      setOpen(open === name ? null : name);
      setMessage(null);
    },
  });
  const status = (name: Line) =>
    message?.line === name &&
    (message.error ? (
      <ErrorBox error={message.error} />
    ) : (
      <p role="status" className="text-sm text-green-700">
        ✓ {tApp('saved')}
      </p>
    ));

  const loadError = settings.error ?? hours.error ?? closed.error;
  if (loadError) return <ErrorBox error={loadError} />;
  if (!settings.data || !hours.data || !closed.data) return <Loading />;

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const coming = closed.data.items.filter((c) => c.closedOn >= today).sort((a, b) => a.closedOn.localeCompare(b.closedOn));
  const closedToday = coming[0]?.closedOn === today;
  const saveMinimum = (value: string | null) =>
    run('minimum', async () => {
      await patch('/settings', { minimumOrderValue: value });
      await settings.reload();
    });

  // "Saturday to Thursday · 09:00 – 17:00"
  const parts = summary(hours.data.days);
  const hoursNow = parts.length
    ? parts.map((p, i) => (
        <span key={i} className="block">
          {hours.data!.days.length === 7 && parts.length === 1 ? t('everyDay') : p.days.map((d) => (d.length === 1 ? tDays(String(d[0])) : t('daysRange', { from: tDays(String(d[0])), to: tDays(String(d[1])) }))).join(t('comma'))} · <bdi dir="ltr">{`${p.opensAt} – ${p.closesAt}`}</bdi>
        </span>
      ))
    : t('noHours');

  const times = (value: { opensAt: string; closesAt: string }, set: (v: { opensAt: string; closesAt: string }) => void) => (
    <div className="grid max-w-md grid-cols-2 gap-2">
      <Field label={t('from')} type="time" required value={value.opensAt} onChange={(e) => set({ ...value, opensAt: e.target.value })} />
      <Field label={t('to')} type="time" required value={value.closesAt} onChange={(e) => set({ ...value, closesAt: e.target.value })} />
    </div>
  );
  const withoutOwnHours = week.open.filter((d) => !week.special[d]);

  return (
    <div className="space-y-3">
      <PageTitle>{t('title')}</PageTitle>

      <Setting title={t('workingHours')} value={hoursNow} {...line('hours')}>
        <OpenStatusBadge status={me.openStatus} />
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run('hours', async () => {
              await put('/settings/working-hours', { days: toDays(week) });
              await hours.reload();
            });
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('openDays')}</legend>
            <div className="flex flex-wrap gap-2">
              {WEEK.map((d) => {
                const on = week.open.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} className="chip" onClick={() => setWeek({ ...week, open: on ? week.open.filter((x) => x !== d) : [...week.open, d] })}>
                    {on && '✓ '}
                    {tDays(String(d))}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {week.open.length > 0 && times(week, (v) => setWeek({ ...week, ...v }))}
          {WEEK.filter((d) => week.open.includes(d) && week.special[d]).map((d) => (
            <div key={d} className="space-y-2 rounded-2xl border border-[var(--line)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{tDays(String(d))}</span>
                <button type="button" className="text-sm text-red-700 underline" onClick={() => setWeek({ ...week, special: { ...week.special, [d]: undefined } })}>
                  {t('remove')}
                </button>
              </div>
              {times(week.special[d]!, (v) => setWeek({ ...week, special: { ...week.special, [d]: v } }))}
            </div>
          ))}
          {week.choosing ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">{t('whichDay')}</p>
              <div className="flex flex-wrap gap-2">
                {WEEK.filter((d) => withoutOwnHours.includes(d)).map((d) => (
                  <button key={d} type="button" className="chip" onClick={() => setWeek({ ...week, choosing: false, special: { ...week.special, [d]: { opensAt: week.opensAt, closesAt: week.closesAt } } })}>
                    {tDays(String(d))}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            withoutOwnHours.length > 1 && (
              <button type="button" className="block text-sm underline" onClick={() => setWeek({ ...week, choosing: true })}>
                {t('differentDay')}
              </button>
            )
          )}
          {status('hours')}
          <button className="btn btn-primary" disabled={busy}>
            {tApp('save')}
          </button>
        </form>
      </Setting>

      <Setting title={t('closedDays')} value={closedToday ? t('closedToday') : coming[0] ? t('nextClosed', { date: fmt(coming[0].closedOn) }) : t('noClosedDays')} {...line('closed')}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy || closedToday}
          onClick={() =>
            run('closed', async () => {
              await post('/settings/closed-days', { closedOn: today });
              await closed.reload();
            })
          }
        >
          {closedToday && '✓ '}
          {t('closedToday')}
        </button>
        <form
          className="grid gap-3 md:grid-cols-[auto_1fr_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void run('closed', async () => {
              await post('/settings/closed-days', { closedOn: newClosed.closedOn, note: newClosed.note || null });
              setNewClosed({ closedOn: '', note: '' });
              await closed.reload();
            });
          }}
        >
          <Field label={t('chooseDate')} type="date" min={today} required value={newClosed.closedOn} onChange={(e) => setNewClosed({ ...newClosed, closedOn: e.target.value })} />
          <Field label={t('note')} value={newClosed.note} onChange={(e) => setNewClosed({ ...newClosed, note: e.target.value })} />
          <button className="btn btn-primary" disabled={busy}>
            {t('addClosedDay')}
          </button>
        </form>
        {status('closed')}
        {coming.length > 0 && (
          <ul className="divide-y divide-[var(--line)]">
            {coming.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {fmt(c.closedOn)}
                  {c.note && <span className="muted"> · {c.note}</span>}
                </span>
                <button
                  type="button"
                  className="text-sm text-red-700 underline"
                  disabled={busy}
                  onClick={() =>
                    run('closed', async () => {
                      await del(`/settings/closed-days/${c.id}`);
                      await closed.reload();
                    })
                  }
                >
                  {t('remove')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Setting>

      <Setting title={t('minimumOrder')} value={settings.data.minimumOrderValue ? <Money v={settings.data.minimumOrderValue} /> : t('minimumOff')} {...line('minimum')}>
        <p className="muted text-sm">{t('minimumHelp')}</p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void saveMinimum(minimum.trim());
          }}
        >
          <Field label={t('minimumAmount')} required inputMode="decimal" dir="ltr" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
          {status('minimum')}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            {settings.data.minimumOrderValue && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void saveMinimum(null)}>
                {t('switchOff')}
              </button>
            )}
          </div>
        </form>
      </Setting>
    </div>
  );
}
