'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Box } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { byDay, useDayNames } from '@/lib/days';
import { linkTo } from '@/lib/links';
import { useMe } from '@/lib/me-context';
import { usePages } from '@/lib/use-pages';
import { Badge, ErrorBox, Loading, Money, PageTitle } from '@/components/ui';
import { Icon } from '@/components/icon';

interface Entry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  about: string | null;
  reason: string | null;
  details: { boxes?: Box[]; before?: { boxes?: Box[] }; after?: { boxes?: Box[] }; amount?: string; invoiceNumber?: string | null; total?: string; paid?: string } | null;
  important: boolean;
  at: string;
  by: string | null;
}

const TYPES = ['order', 'trip', 'payment', 'invoice', 'customer_return', 'product', 'supplier', 'receipt', 'supplier_return', 'customer', 'employee', 'settings'] as const;

// OWN-10: who did what and when, every line with a name (C-30). Entries cannot be changed.
export default function ActivityPage() {
  const t = useTranslations('activity');
  const tA = useTranslations('actions');
  const tB = useTranslations('boxes');
  const tReduce = useTranslations('reduceReason');
  const tFail = useTranslations('failReason');
  const tReturn = useTranslations('returns');
  const tSupplier = useTranslations('supplierReturns');
  const { me } = useMe();
  const names = useDayNames();
  const [important, setImportant] = useState(false);
  const [type, setType] = useState('');
  const [person, setPerson] = useState('');
  const [day, setDay] = useState('');
  const query = new URLSearchParams({ ...(important && { important: '1' }), ...(type && { type }), ...(person && { userId: person }), ...(day && { from: day, to: day }) }).toString();
  const { data, error, showMore } = usePages<{ items: Entry[]; people: Array<{ userId: string; name: string }> }>('/activity', query);

  // Who got which boxes, before and after (BOX-01)
  const list = (boxes: Box[]) => boxes.map((b) => tB(b)).join(tB('comma'));
  const boxes = (d: Entry['details']) => {
    const [before, after] = [d?.before?.boxes, d?.after?.boxes ?? d?.boxes];
    if (!after || String(before) === String(after)) return null;
    return before ? t('boxesChanged', { before: list(before), after: list(after) }) : list(after);
  };
  const label = (a: string) => (tA.has(a) ? tA(a) : a.replace(/_/g, ' '));
  // A reason is a person's own words, or one of the fixed choices, saved as a code
  const reason = (r: string) =>
    !/^[a-z_]+$/.test(r) ? r : tReduce.has(r) ? tReduce(r) : tFail.has(r) ? tFail(r) : tReturn.has(`reason_${r}`) ? tReturn(`reason_${r}`) : tSupplier.has(r) ? tSupplier(r) : r;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <select className="field" aria-label={t('person')} value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">{t('everyone')}</option>
          {data?.people.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="field" aria-label={t('type')} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t('all')}</option>
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`type_${x}`)}
            </option>
          ))}
        </select>
        <input type="date" className="field max-sm:col-span-2" aria-label={t('day')} value={day} onChange={(e) => setDay(e.target.value)} />
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="h-5 w-5" checked={important} onChange={(e) => setImportant(e.target.checked)} />
        {t('important')}
      </label>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        byDay(data.items, (a) => a.at).map((d) => (
          <section key={d.day} className="space-y-2">
            <h2 className="muted text-sm font-semibold">{names.day(d.day)}</h2>
            <ul className="card divide-y divide-[var(--line)]">
              {d.items.map((a) => {
                const to = linkTo(me, a.entityType, a.entityId);
                return (
                  <li key={a.id} className="flex items-start gap-3 p-4">
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--soft-blue)] font-bold text-[var(--brand-text)]">
                      {a.by ? a.by.trim().charAt(0).toUpperCase() : <Icon name="gear" size={20} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <b className="min-w-0 break-words">{a.by ?? t('system')}</b>
                        <span className="muted shrink-0 text-xs">{names.time(a.at)}</span>
                      </div>
                      <div className="text-sm break-words">
                        {label(a.action)}
                        {a.about && (
                          <>
                            {' · '}
                            {to ? (
                              <Link href={to} className="font-semibold text-[var(--brand-text)] underline underline-offset-4">
                                <bdi>{a.about}</bdi>
                              </Link>
                            ) : (
                              <bdi className="font-semibold">{a.about}</bdi>
                            )}
                          </>
                        )}
                        {a.details?.amount && (
                          <>
                            {' · '}
                            <Money v={a.details.amount} />
                          </>
                        )}{' '}
                        {a.important && <Badge tone="red">{t('importantOne')}</Badge>}
                      </div>
                      {a.action === 'receipt_confirmed' && a.details?.total && (
                        <div className="muted mt-1 flex flex-wrap gap-x-3 text-sm">
                          {a.details.invoiceNumber && <span>{t('invoiceNo', { number: a.details.invoiceNumber })}</span>}
                          <span>
                            {t('invoiceTotal')}: <Money v={a.details.total} />
                          </span>
                          <span>
                            {t('invoicePaid')}: <Money v={a.details.paid ?? '0.00'} />
                          </span>
                        </div>
                      )}
                      {boxes(a.details) && <div className="muted mt-1 text-sm">{boxes(a.details)}</div>}
                      {a.reason && <div className="mt-1 text-sm break-words">{t('reason', { reason: reason(a.reason) })}</div>}
                    </div>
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
