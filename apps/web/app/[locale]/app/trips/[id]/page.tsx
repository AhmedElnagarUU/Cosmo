'use client';

import { use, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DOOR_PAYMENT_METHODS, FAILURE_REASONS } from '@cosmo/shared';
import { useRouter } from '@/i18n/navigation';
import { del, get, patch, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useName, type Named } from '@/lib/catalog';
import { ReasonButton } from '@/components/reason-button';
import { Badge, Card, ErrorBox, Loading, PageTitle, Money, Field, isFilled } from '@/components/ui';

interface Stop {
  id: string;
  position: number;
  orderId: string;
  orderNumber: string;
  customer: { businessName: string; phone: string; address: string; area: string | null };
  total: string;
  paymentChoice: 'on_arrival' | 'credit';
  refusedCredit: string | null;
  toCollect: string;
  result: 'waiting' | 'delivered' | 'failed';
  failureReason: string | null;
  failureNote: string | null;
  keepCold: boolean;
  lines: Array<{ id: string; product: Named; quantity: number; bonusQty: number; keepCold: boolean }>;
  payments: Array<{ id: string; amount: string; method: string; reference: string | null; status: string }>;
}
interface Trip {
  id: string;
  tripNumber: string;
  status: 'planned' | 'in_progress' | 'finished' | 'closed';
  deliveryPersonId: string;
  deliveryPerson: string | null;
  cashExpected: string | null;
  cashReceived: string | null;
  stops: Stop[];
}

const key = () => 'k' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// DEL-01 to DEL-08 on the phone, and the delivery manager's view of one trip (DM-04)
export default function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('delivery');
  const tF = useTranslations('failReason');
  const tM = useTranslations('methods');
  const name = useName();
  const router = useRouter();
  const { me } = useMe();
  const { data, error, setData } = useLoad(() => get<Trip>(`/trips/${id}`), [id]);
  const [open, setOpen] = useState<{ stopId: string; mode: 'refused' | 'fail' | 'pay' } | null>(null);
  const show = (stopId: string, mode: 'refused' | 'fail' | 'pay') => {
    setRefused({});
    setRefusedReason('');
    setActionError(null);
    setOpen({ stopId, mode });
  };
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [refusedReason, setRefusedReason] = useState('');
  const [fail, setFail] = useState({ reason: 'not_available', note: '' });
  const [pay, setPay] = useState({ method: 'cash', amount: '', reference: '' });
  // One key for the money of each stop, so the same money is never recorded twice, also after a lost answer
  const payKeys = useRef<Record<string, string>>({});
  async function sendMoney(stopId: string, path: 'deliver' | 'payments', body?: object) {
    const trip = await post<Trip>(`/trip-stops/${stopId}/${path}`, body, { 'Idempotency-Key': (payKeys.current[stopId] ??= key()) });
    delete payKeys.current[stopId];
    return trip;
  }
  const [actionError, setActionError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [cash, setCash] = useState({ amount: '', note: '' });
  const tB = useTranslations('billing');
  const tApp = useTranslations('app');

  async function run(fn: () => Promise<Trip>) {
    setBusy(true);
    setActionError(null);
    try {
      setData(await fn());
      // On a slow connection the person may already be at the next stop: that one stays open
      setOpen((now) => (now === open ? null : now));
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  }

  // For the money: the answer has no trip in it, so the trip is read again
  async function check(path: string, body?: object) {
    await post(path, body);
    return get<Trip>(`/trips/${id}`);
  }

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const mine = data.deliveryPersonId === me.userId;
  const isManager = may(me, 'trips.plan');
  const checksMoney = may(me, 'money.manage');
  const cashMatches = data.cashReceived !== null && Number(data.cashReceived) === Number(data.cashExpected);

  return (
    <div className="space-y-4">
      <PageTitle action={<Badge tone={data.status === 'in_progress' ? 'accent' : 'gray'}>{t(data.status)}</Badge>}>
        <span dir="ltr">{data.tripNumber}</span> · {data.deliveryPerson}
      </PageTitle>
      <ErrorBox error={actionError} />

      {mine && data.status === 'planned' && (
        <Card className="space-y-2">
          <p className="muted text-sm">{t('startHelp')}</p>
          <button type="button" className="btn btn-primary w-full text-lg" disabled={busy} onClick={() => run(() => post<Trip>(`/trips/${id}/start`))}>
            {t('start')}
          </button>
        </Card>
      )}
      {isManager && data.status === 'planned' && (
        <button
          type="button"
          className="btn btn-secondary text-red-700"
          disabled={busy}
          onClick={async () => {
            await del(`/trips/${id}`).catch(setActionError);
            router.replace('/app/delivery');
          }}
        >
          {t('deleteTrip')}
        </button>
      )}
      {data.cashExpected && <Card className="text-lg font-bold">{t('cashTotal', { amount: data.cashExpected })}</Card>}
      {data.cashReceived !== null && (
        <Card className="flex flex-wrap items-center justify-between gap-2">
          <span>{tB('cashReceived', { amount: data.cashReceived })}</span>
          <Badge tone={cashMatches ? 'green' : 'red'}>{cashMatches ? tB('cashMatches') : tB('cashDiffers')}</Badge>
        </Card>
      )}
      {/* ACC-03: the cash is entered once. When it matches, its payments are confirmed with it. A difference needs a note. */}
      {checksMoney && data.status === 'finished' && !cashMatches && (
        <Card>
          <form className="space-y-2" onSubmit={(e) => e.preventDefault()}>
            <h2 className="font-bold">{tB('cashHandover')}</h2>
            <p className="muted text-sm">
              {tB('cashExpected', { amount: data.cashExpected ?? '0.00' })}. {tB('cashHelp')}
            </p>
            <Field label={t('amount')} dir="ltr" inputMode="decimal" required value={cash.amount} onChange={(e) => setCash({ ...cash, amount: e.target.value })} />
            {cash.amount !== '' && Number(cash.amount) !== Number(data.cashExpected) && (
              <Field label={tB('cashNote')} required value={cash.note} onChange={(e) => setCash({ ...cash, note: e.target.value })} />
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={(e) =>
                isFilled(e) &&
                run(() => check(`/trips/${id}/cash-handover`, { cashReceived: cash.amount, note: Number(cash.amount) === Number(data.cashExpected) ? null : cash.note }))
              }
            >
              {tB('save')}
            </button>
          </form>
        </Card>
      )}

      {data.stops.map((s, i) => {
        const isOpen = open?.stopId === s.id;
        return (
          <Card key={s.id} className={`space-y-2 ${s.result === 'delivered' ? 'border-green-500' : s.result === 'failed' ? 'border-red-500' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="muted text-xs">{t('position', { n: s.position })}</div>
                <div className="text-lg font-semibold">{s.customer.businessName}</div>
                <div className="text-sm">
                  {s.customer.address}
                  {s.customer.area && ` · ${s.customer.area}`}
                </div>
              </div>
              <a href={`tel:${s.customer.phone}`} className="btn btn-secondary shrink-0">
                📞 {t('call')}
              </a>
            </div>
            <ul className="text-sm">
              {s.lines.map((l) => (
                <li key={l.id}>
                  {l.quantity}
                  {l.bonusQty > 0 && ` + ${l.bonusQty}`} × {name(l.product)} {l.keepCold && '❄'}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span dir="ltr" className="muted">
                {s.orderNumber}
              </span>
              {s.paymentChoice === 'credit' ? (
                <Badge>{t('nothingToCollect')}</Badge>
              ) : (
                s.toCollect !== '0.00' && <Badge tone="accent">
                  {t('toCollect')}: {s.toCollect}
                </Badge>
              )}
              {s.refusedCredit && <Badge tone="red">{t('refusedCredit', { amount: s.refusedCredit })}</Badge>}
              {s.result === 'delivered' && <Badge tone="green">{t('delivered')}</Badge>}
              {s.result === 'failed' && (
                <Badge tone="red">
                  {t('failed')}: {tF(s.failureReason!)}
                </Badge>
              )}
            </div>
            {s.payments.map((p) => (
              <div key={p.id} className="space-y-2 text-sm">
                <div>
                  <Money v={p.amount} /> · {tM(p.method)}
                  {p.reference && (
                    <>
                      {' '}
                      · <span dir="ltr">{p.reference}</span>
                    </>
                  )}{' '}
                  {p.status === 'waiting' && <span className="muted">· {t('waitingConfirm')}</span>}
                  {p.status !== 'waiting' && <Badge tone={p.status === 'confirmed' ? 'green' : 'red'}>{tB(p.status as 'confirmed')}</Badge>}
                </div>
                {/* What the cash did not confirm is checked here, one by one (ACC-02) */}
                {checksMoney && p.status === 'waiting' && data.status === 'finished' && data.cashReceived !== null && (
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => check(`/payments/${p.id}/confirm`))}>
                      ✓ {tB('confirm')}
                    </button>
                    <ReasonButton kind="rejectPayment" label={tB('reject')} className="btn btn-secondary text-red-700" disabled={busy} onReason={(reason) => void run(() => check(`/payments/${p.id}/reject`, { reason }))} />
                  </div>
                )}
              </div>
            ))}

            {/* DEL-04: the usual case is one tap (C-110). The other cases have their own button. */}
            {mine && data.status === 'in_progress' && s.result === 'waiting' && !isOpen && (
              <div className="grid grid-cols-2 gap-2">
                {s.toCollect === '0.00' ? (
                  <button type="button" className="btn btn-primary col-span-2 text-lg" disabled={busy} onClick={() => run(() => post<Trip>(`/trip-stops/${s.id}/deliver`))}>
                    ✓ {t('deliver')}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary col-span-2 text-lg"
                      disabled={busy}
                      onClick={() => run(() => sendMoney(s.id, 'deliver', { payment: { method: 'cash', amount: s.toCollect } }))}
                    >
                      ✓ {t('deliverPaid', { amount: s.toCollect })}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary col-span-2"
                      onClick={() => {
                        setPay({ method: 'instapay', amount: s.toCollect, reference: '' });
                        show(s.id, 'pay');
                      }}
                    >
                      {t('otherPayment')}
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => show(s.id, 'refused')}>
                  {t('someRefused')}
                </button>
                <button type="button" className="btn btn-secondary text-red-700" onClick={() => show(s.id, 'fail')}>
                  {t('failed')}
                </button>
                {i > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary col-span-2"
                    disabled={busy}
                    onClick={() => {
                      const ids = data.stops.map((x) => x.id);
                      [ids[i - 1], ids[i]] = [ids[i]!, ids[i - 1]!];
                      void run(() => patch<Trip>(`/trips/${id}/stop-order`, { stopIds: ids }));
                    }}
                  >
                    ↑ {t('moveUp')}
                  </button>
                )}
              </div>
            )}

            {isOpen && open.mode === 'refused' && (
              <form className="space-y-2 rounded-lg border border-[var(--line)] p-2" onSubmit={(e) => e.preventDefault()}>
                <p className="text-sm font-medium">{t('refused')}</p>
                {s.lines.map((l) => (
                  <label key={l.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{name(l.product)}</span>
                    <input
                      className="field w-20 text-center"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={l.quantity + l.bonusQty}
                      placeholder="0"
                      value={refused[l.id] ?? ''}
                      onChange={(e) => setRefused({ ...refused, [l.id]: e.target.value })}
                    />
                  </label>
                ))}
                <Field label={t('refusedReason')} required value={refusedReason} onChange={(e) => setRefusedReason(e.target.value)} />
                {s.paymentChoice === 'on_arrival' && <p className="muted text-sm">{t('refusedHelp')}</p>}
                <button
                  type="button"
                  className="btn btn-primary w-full"
                  disabled={busy || !Object.values(refused).some((v) => Number(v) > 0)}
                  onClick={(e) =>
                    isFilled(e) &&
                    run(() =>
                      post<Trip>(`/trip-stops/${s.id}/deliver`, {
                        refused: Object.entries(refused)
                          .filter(([, v]) => Number(v) > 0)
                          .map(([orderLineId, v]) => ({ orderLineId, quantity: Number(v) })),
                        refusedReason,
                      }),
                    )
                  }
                >
                  ✓ {t('deliver')}
                </button>
              </form>
            )}

            {isOpen && open.mode === 'fail' && (
              <form className="space-y-2 rounded-lg border border-[var(--line)] p-2" onSubmit={(e) => e.preventDefault()}>
                <select className="field" value={fail.reason} onChange={(e) => setFail({ ...fail, reason: e.target.value })}>
                  {FAILURE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {tF(r)}
                    </option>
                  ))}
                </select>
                <Field label={t('note')} required={fail.reason === 'other'} value={fail.note} onChange={(e) => setFail({ ...fail, note: e.target.value })} />
                <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={(e) => isFilled(e) && run(() => post<Trip>(`/trip-stops/${s.id}/fail`, { reason: fail.reason, note: fail.note || null }))}>
                  {t('failed')}
                </button>
              </form>
            )}

            {/* DEL-05: another way to pay, or less than the full amount. It waits for the accountant (C-27). */}
            {isOpen && open.mode === 'pay' && (
              <form className="space-y-2 rounded-lg border border-[var(--line)] p-2" onSubmit={(e) => e.preventDefault()}>
                <select className="field" aria-label={t('method')} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                  {[...DOOR_PAYMENT_METHODS, ...(s.result === 'waiting' ? ['none'] : [])].map((m) => (
                    <option key={m} value={m}>
                      {m === 'none' ? t('notPaid') : tM(m)}
                    </option>
                  ))}
                </select>
                {pay.method !== 'none' && <Field label={t('amount')} dir="ltr" inputMode="decimal" required value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />}
                {pay.method !== 'none' && pay.method !== 'cash' && <Field label={t('reference')} dir="ltr" required value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />}
                <button
                  type="button"
                  className="btn btn-primary w-full"
                  disabled={busy}
                  onClick={(e) =>
                    isFilled(e) &&
                    run(() => {
                      const payment = pay.method === 'none' ? undefined : { method: pay.method, amount: pay.amount, reference: pay.method === 'cash' ? null : pay.reference };
                      return s.result === 'waiting' ? sendMoney(s.id, 'deliver', { payment }) : sendMoney(s.id, 'payments', payment);
                    })
                  }
                >
                  {s.result === 'waiting' ? `✓ ${t('deliver')}` : t('pay')}
                </button>
              </form>
            )}
            {isOpen && (
              <button type="button" className="btn btn-secondary w-full" onClick={() => setOpen(null)}>
                {tApp('back')}
              </button>
            )}
            {mine && !isOpen && s.result === 'delivered' && s.toCollect !== '0.00' && data.status !== 'closed' && (
              <button
                type="button"
                className="btn btn-primary w-full"
                onClick={() => {
                  setPay({ method: 'cash', amount: s.toCollect, reference: '' });
                  show(s.id, 'pay');
                }}
              >
                {t('pay')} ({s.toCollect})
              </button>
            )}
          </Card>
        );
      })}
    </div>
  );
}
