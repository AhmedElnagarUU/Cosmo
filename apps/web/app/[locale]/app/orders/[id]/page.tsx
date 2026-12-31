'use client';

import { use, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { REDUCE_REASONS } from '@cosmo/shared';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat, useName, type Named } from '@/lib/catalog';
import { Badge, Card, ErrorBox, Loading, PageTitle, Money, Field, isFilled } from '@/components/ui';
import { ReasonButton } from '@/components/reason-button';
import { OrderProblems, type Problem } from '@/components/order-problems';
import { OrderStatusBadge } from '@/components/order-status';

interface Line {
  id: string;
  product: Named;
  packSize: string | null;
  keepCold: boolean;
  mustHave: boolean;
  orderedQty: number;
  currentQty: number;
  bonusQty: number;
  unitPrice: string;
  discountPercent: string | null;
  lineTotal: string;
  changes: Array<{ stage: string; oldQty: number; newQty: number; reason: string; note: string | null; by: string | null; at: string }>;
}
interface Order {
  id: string;
  orderNumber: string;
  invoiceId: string | null;
  status: string;
  paymentChoice: 'on_arrival' | 'credit';
  customer: { id: string; businessName: string; phone?: string; address?: string };
  placedBy: string | null;
  subtotal: string;
  discountTotal: string;
  total: string;
  placedWhileClosed: boolean;
  placedAt: string;
  reportedToOwner?: boolean;
  problems?: Problem[];
  preparing?: { name: string | null; me: boolean } | null;
  lines: Line[];
  history: Array<{ from: string | null; to: string; by: string | null; reason: string | null; at: string }>;
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('orders');
  const tCart = useTranslations('cart');
  const tStatus = useTranslations('orderStatus');
  const tReason = useTranslations('reduceReason');
  const tApp = useTranslations('app');
  const tPrep = useTranslations('prepare');
  const tRet = useTranslations('returns');
  const name = useName();
  const fmt = useDateFormat();
  const router = useRouter();
  const placed = useSearchParams().get('placed') === '1';
  const { me } = useMe();
  const staff = me.userType === 'employee';
  const canDecide = staff && may(me, 'orders.decide');
  // C-110: someone who does both jobs does both with one tap
  const acceptAndPrepare = may(me, 'orders.prepare');
  const { data, error, setData } = useLoad(() => get<Order>(`/orders/${id}`), [id]);
  const [editing, setEditing] = useState<Record<string, { qty: string; reason: string; note: string }> | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function act(path: string, body?: object) {
    setBusy(true);
    setActionError(null);
    try {
      const next = await post<Order>(`/orders/${id}/${path}`, body);
      setData(next);
      setEditing(null);
      if (path === 'accept' && next.status === 'preparing') router.push(`/app/orders/${id}/prepare`);
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  }

  async function takeOver() {
    setBusy(true);
    setActionError(null);
    try {
      await post(`/orders/${id}/release-preparing`);
      router.push(`/app/orders/${id}/prepare`);
    } catch (e) {
      setActionError(e);
      setBusy(false);
    }
  }

  async function solve(problemId: string) {
    setBusy(true);
    setActionError(null);
    try {
      const { problems } = await post<{ problems: Problem[] }>(`/orders/${id}/problems/solve`, { problemId });
      setData((old) => old && { ...old, problems });
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const o = data;
  const customerCanCancel = !staff && ['placed', 'accepted'].includes(o.status);
  // A new order is rejected, not cancelled: two buttons for the same thing are one too many
  const staffCanCancel = canDecide && ['waiting_for_customer', 'accepted', 'preparing', 'ready'].includes(o.status);

  return (
    <div className="space-y-4">
      <PageTitle action={<OrderStatusBadge status={o.status} staff={staff} />}>
        <span dir="ltr">{o.orderNumber}</span>
        {staff && ` · ${o.customer.businessName}`}
      </PageTitle>
      {placed && o.status === 'placed' && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-green-900">
          {tCart('placed', { number: o.orderNumber })}
        </p>
      )}
      <ErrorBox error={actionError} />

      <OrderProblems
        problems={o.problems ?? []}
        busy={busy}
        onSolve={canDecide && !['cancelled', 'rejected'].includes(o.status) ? (problemId) => void solve(problemId) : undefined}
      />

      {/* C-39: the customer answers a change to a must-have product */}
      {!staff && o.status === 'waiting_for_customer' && (
        <Card className="space-y-3 border-brand">
          <h2 className="font-bold">{t('answerTitle')}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('answer', { answer: 'accept_change' })}>
              {t('acceptChange')}
            </button>
            <button type="button" className="btn btn-secondary text-red-700" disabled={busy} onClick={() => act('answer', { answer: 'cancel' })}>
              {t('cancelOrder')}
            </button>
          </div>
        </Card>
      )}

      <Card className="space-y-1 text-sm">
        <div>
          {t('placedAt')}: {fmt(o.placedAt, true)}
          {o.placedBy && ` · ${t('placedBy', { name: o.placedBy })}`}
        </div>
        <div>
          {t('payment')}: {o.paymentChoice === 'credit' ? t('credit') : t('onArrival')}
        </div>
        {staff && o.customer.phone && (
          <div className="muted">
            <span dir="ltr">{o.customer.phone}</span> · {o.customer.address}
          </div>
        )}
        <div className="flex flex-wrap gap-1 pt-1">
          {staff && o.placedWhileClosed && <Badge>{t('closed')}</Badge>}
          {o.reportedToOwner && <Badge tone="red">{t('waitingLong')}</Badge>}
        </div>
        {o.invoiceId && (
          <Link href={`/app/invoices/${o.invoiceId}`} className="btn btn-secondary mt-2">
            {t('seeInvoice')}
          </Link>
        )}
      </Card>

      <Card className="space-y-3">
        {o.lines.map((l) => {
          const ed = editing?.[l.id];
          return (
            <div key={l.id} className={`space-y-1 border-b border-[var(--line)] pb-3 last:border-0 ${l.currentQty === 0 ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-semibold">{name(l.product)}</span>
                <span className="font-bold">
                  <Money v={l.lineTotal} />
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  {l.currentQty !== l.orderedQty ? (
                    <span dir="ltr">
                      <span className="line-through">{l.orderedQty}</span> → <b>{l.currentQty}</b>
                    </span>
                  ) : (
                    <b>{l.currentQty}</b>
                  )}{' '}
                  × <span dir="ltr">{l.unitPrice}</span>
                  {l.discountPercent && ` (−${Number(l.discountPercent)}%)`}
                </span>
                {l.bonusQty > 0 && <Badge tone="green">{t('free', { n: l.bonusQty })}</Badge>}
                {l.mustHave && <Badge tone="accent">{t('mustHave')}</Badge>}
                {l.keepCold && <Badge tone="accent">❄ {t('keepCold')}</Badge>}
              </div>
              {l.changes.map((c, i) => (
                <div key={i} className="text-xs text-amber-800">
                  <span dir="ltr">
                    {c.oldQty} → {c.newQty}
                  </span>{' '}
                  · {tReason(c.reason)}
                  {c.note && `: ${c.note}`}
                  {staff && c.by && ` · ${c.by}`}
                </div>
              ))}
              {ed && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    className="field"
                    type="number"
                    min={0}
                    max={l.currentQty}
                    placeholder={t('newQty')}
                    value={ed.qty}
                    onChange={(e) => setEditing({ ...editing!, [l.id]: { ...ed, qty: e.target.value } })}
                  />
                  <select className="field" value={ed.reason} onChange={(e) => setEditing({ ...editing!, [l.id]: { ...ed, reason: e.target.value } })}>
                    {REDUCE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {tReason(r)}
                      </option>
                    ))}
                  </select>
                  {ed.reason === 'other' && (
                    <div className="col-span-2">
                      <Field form="changes" label={t('reason')} required={ed.qty !== ''} value={ed.note} onChange={(e) => setEditing({ ...editing!, [l.id]: { ...ed, note: e.target.value } })} />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className="space-y-1 border-t border-[var(--line)] pt-2">
          {o.discountTotal !== '0.00' && (
            <div className="flex justify-between text-sm text-green-700">
              <span>{tCart('discount')}</span>
              <span><Money minus v={o.discountTotal} /></span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold">
            <span>{tCart('total')}</span>
            <span><Money v={o.total} /></span>
          </div>
        </div>
      </Card>

      {/* STK-04, STK-05, STK-18 */}
      {canDecide && o.status === 'placed' && (
        <Card className="grid grid-cols-2 gap-2">
          {editing ? (
            <>
              <form id="changes" className="hidden" onSubmit={(e) => e.preventDefault()} />
              <button
                type="button"
                form="changes"
                className="btn btn-primary col-span-2"
                disabled={busy}
                onClick={(e) =>
                  isFilled(e) &&
                  act('accept', {
                    changes: Object.entries(editing)
                      .filter(([, v]) => v.qty !== '')
                      .map(([lineId, v]) => ({ orderLineId: lineId, newQuantity: Number(v.qty), reason: v.reason, note: v.note || null })),
                  })
                }
              >
                {t('acceptWithChanges')}
              </button>
              <button type="button" className="btn btn-secondary col-span-2" onClick={() => setEditing(null)}>
                {tApp('back')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary col-span-2 text-lg" disabled={busy} onClick={() => act('accept', { changes: [], prepare: acceptAndPrepare })}>
                {acceptAndPrepare ? t('acceptAndPrepare') : t('accept')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditing(Object.fromEntries(o.lines.map((l) => [l.id, { qty: '', reason: 'not_found', note: '' }])))}
              >
                {t('changeQty')}
              </button>
              <ReasonButton kind="rejectOrder" label={t('reject')} className="btn btn-secondary text-red-700" disabled={busy} onReason={(reason) => void act('reject', { reason })} />
            </>
          )}
        </Card>
      )}

      {/* C-77: someone else has it. The owner can take it over, for example when that person went home. */}
      {o.preparing && !o.preparing.me && (
        <Card className="space-y-3">
          <p className="font-semibold">{tPrep('someoneElse', { name: o.preparing.name ?? '' })}</p>
          {me.isOwner && (
            <button type="button" className="btn btn-secondary w-full" disabled={busy} onClick={() => confirm(tPrep('takeOverSure', { name: o.preparing!.name ?? '' })) && void takeOver()}>
              {tPrep('takeOver')}
            </button>
          )}
        </Card>
      )}
      {may(me, 'orders.prepare') && (o.status === 'accepted' || (o.status === 'preparing' && (!o.preparing || o.preparing.me))) && (
        <Link href={`/app/orders/${o.id}/prepare`} className="btn btn-primary w-full">
          {o.status === 'accepted' ? tPrep('start') : tPrep('continue')}
        </Link>
      )}

      {staff && o.status === 'delivered' && may(me, 'returns.start') && (
        <Link href={`/app/returns/new?orderId=${o.id}`} className="btn btn-secondary w-full">
          {tRet('new')}
        </Link>
      )}

      {staff
        ? staffCanCancel && <ReasonButton kind="cancelOrder" label={t('cancel')} className="btn btn-secondary text-red-700" disabled={busy} onReason={(reason) => void act('cancel', { reason })} />
        : customerCanCancel && (
            <button type="button" className="btn btn-secondary text-red-700" disabled={busy} onClick={() => confirm(t('confirmCancel')) && void act('cancel', {})}>
              {t('cancel')}
            </button>
          )}

      <Card className="space-y-1">
        <h2 className="font-bold">{t('history')}</h2>
        <ul className="text-sm">
          {o.history.map((h, i) => (
            <li key={i} className="py-1">
              {tStatus(h.to)} · <span className="muted">{fmt(h.at, true)}</span>
              {h.by && <span className="muted"> · {h.by}</span>}
              {h.reason && <div className="text-red-700">{h.reason}</div>}
            </li>
          ))}
        </ul>
      </Card>
      <Link href="/app/orders" className="btn btn-secondary">
        {tApp('back')}
      </Link>
    </div>
  );
}
