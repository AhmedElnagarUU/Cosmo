'use client';

import { use, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { REDUCE_REASONS } from '@cosmo/shared';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post, put } from '@/lib/api';
import { useName, type Named } from '@/lib/catalog';
import { useMe } from '@/lib/me-context';
import { ReasonButton } from '@/components/reason-button';
import { ScanBox, type ScanResult } from '@/components/scan-box';
import { OrderProblems, type Problem } from '@/components/order-problems';
import { Badge, Card, ErrorBox, Loading, PageTitle, Field, isFilled } from '@/components/ui';

interface BatchOption {
  batchId: string;
  batchNumber: string | null;
  expiryDate: string | null;
  available: number;
  nearExpiry: boolean;
}
interface PrepLine {
  orderLineId: string;
  product: Named;
  barcode: string | null;
  keepCold: boolean;
  mustHave: boolean;
  quantity: number;
  bonusQty: number;
  need: number;
  batches: BatchOption[];
  recommended: Array<{ batchId: string; quantity: number }>;
  picks: Array<{ batchId: string; quantity: number }>;
  picked: number;
}
interface View {
  status: string;
  preparingByMe: boolean;
  problems: Problem[];
  lines: PrepLine[];
}

type Draft = Record<string, string>;

const sumOf = (d: Draft) => Object.values(d).reduce((s, v) => s + (Number(v) || 0), 0);
const toPicks = (d: Draft) => Object.entries(d).filter(([, v]) => Number(v) > 0).map(([batchId, v]) => ({ batchId, quantity: Number(v) }));
// What was saved for the product, or else the suggested batches (C-14)
const draftOf = (l: PrepLine): Draft => Object.fromEntries((l.picks.length ? l.picks : l.recommended).map((p) => [p.batchId, String(p.quantity)]));
// Full, from batches that are still there and have enough
const isRight = (l: PrepLine, d: Draft) => sumOf(d) === l.need && toPicks(d).every((p) => (l.batches.find((b) => b.batchId === p.batchId)?.available ?? 0) >= p.quantity);

// STK-07 to STK-11: the suggested batches are filled in, and one button says that everything is picked (C-110).
// A product is opened only when something is different. The ticks help the person to remember, and nothing needs them.
// Kept while the page is open or reloaded, for example after the phone was locked
function useTicks(orderId: string) {
  const key = `ticks-${orderId}`;
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => {
    try {
      setTicked(JSON.parse(sessionStorage.getItem(key) ?? '[]') as string[]);
    } catch {
      // Without storage the ticks are only on the screen
    }
  }, [key]);
  const save = (next: string[]) => {
    setTicked(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      // See above
    }
  };
  return [ticked, save] as const;
}

export default function PreparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('prepare');
  const tO = useTranslations('orders');
  const tR = useTranslations('reduceReason');
  const tApp = useTranslations('app');
  const tS = useTranslations('scan');
  const name = useName();
  const router = useRouter();
  const { me } = useMe();
  const [ticked, setTicked] = useTicks(id);
  const [view, setView] = useState<View | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [opened, setOpened] = useState<string[]>([]);
  const [reduce, setReduce] = useState<{ lineId: string; qty: string; reason: string; note: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // Numbers that were typed for the other products stay as they are
  function load(v: View, savedLine?: string) {
    setView(v);
    setDrafts((old) =>
      Object.fromEntries(
        v.lines.map((l) => {
          const typed = l.orderLineId === savedLine ? undefined : old[l.orderLineId];
          // A batch that cannot be picked any more is taken out
          return [l.orderLineId, typed ? Object.fromEntries(Object.entries(typed).filter(([batchId]) => l.batches.some((b) => b.batchId === batchId))) : draftOf(l)];
        }),
      ),
    );
    if (savedLine) setOpened((old) => old.filter((x) => x !== savedLine));
  }

  useEffect(() => {
    // Opening the page starts preparation, or continues it (C-77)
    post<View>(`/orders/${id}/start-preparing`).then((v) => load(v)).catch(setError);
  }, [id]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
      // A batch may have changed since the page was opened: show what is there now
      await get<View>(`/orders/${id}/preparation`).then((v) => load(v)).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  if (!view) return error ? <ErrorBox error={error} /> : <Loading />;
  const wrong = view.lines.filter((l) => !isRight(l, drafts[l.orderLineId] ?? {}));

  // STK-09: a right scan ticks the product, a wrong one says so
  function scan(code: string): ScanResult {
    const found = view!.lines.filter((l) => l.barcode === code);
    if (found.length === 0) return { ok: false, text: tS('notInOrder', { code }) };
    const next = found.find((l) => !ticked.includes(l.orderLineId));
    const line = next ?? found[0]!;
    document.getElementById(`line-${line.orderLineId}`)?.scrollIntoView({ block: 'nearest' });
    if (!next) return { ok: true, text: tS('already', { name: name(line.product) }) };
    setTicked([...ticked, line.orderLineId]);
    return { ok: true, text: tS('right', { name: name(line.product), n: line.need }) };
  }

  return (
    <div className="space-y-4">
      <PageTitle action={<span className="muted shrink-0 font-semibold">{t('ticked', { n: view.lines.filter((l) => ticked.includes(l.orderLineId)).length, all: view.lines.length })}</span>}>{t('title')}</PageTitle>
      <p className="muted text-sm">{t('help')}</p>
      <OrderProblems problems={view.problems} />
      {view.lines.some((l) => l.barcode) && <ScanBox onScan={scan} />}
      {view.lines.map((l) => {
        const d = drafts[l.orderLineId] ?? {};
        const sum = sumOf(d);
        const right = !wrong.includes(l);
        const isOpen = !right || opened.includes(l.orderLineId);
        const isTicked = ticked.includes(l.orderLineId);
        const r = reduce?.lineId === l.orderLineId ? reduce : null;
        return (
          <Card key={l.orderLineId} id={`line-${l.orderLineId}`} className={`space-y-3 ${!right ? 'border-red-500' : isTicked ? 'border-green-500' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-6 shrink-0 accent-green-600"
                  checked={isTicked}
                  onChange={(e) => setTicked(e.target.checked ? [...ticked, l.orderLineId] : ticked.filter((x) => x !== l.orderLineId))}
                />
                <span className="min-w-0">
                  <span className="block text-lg font-semibold">{name(l.product)}</span>
                  {l.barcode && (
                    <span className="muted block text-xs">
                      <span dir="ltr">{l.barcode}</span>
                    </span>
                  )}
                </span>
              </label>
              <div className="shrink-0 text-end">
                <div className="text-xl font-bold">{t('need', { n: l.need })}</div>
                {l.bonusQty > 0 && <div className="muted text-xs">{t('free', { n: l.bonusQty })}</div>}
              </div>
            </div>
            {(l.mustHave || l.keepCold || !right) && (
              <div className="flex flex-wrap gap-1">
                {l.mustHave && <Badge tone="accent">{tO('mustHave')}</Badge>}
                {l.keepCold && <Badge tone="accent">❄ {tO('keepCold')}</Badge>}
                {!right && <Badge tone="red">{t('picked', { n: sum, need: l.need })}</Badge>}
              </div>
            )}
            {!isOpen ? (
              <div className="flex items-end justify-between gap-2">
                <ul className="min-w-0 space-y-1 text-sm">
                  {l.batches
                    .filter((b) => Number(d[b.batchId]) > 0)
                    .map((b) => (
                      <li key={b.batchId} className="flex flex-wrap items-center gap-x-2">
                        <b>{d[b.batchId]} ×</b>
                        <span dir="ltr">
                          {b.batchNumber ?? '—'}
                          {b.expiryDate && ` · ${b.expiryDate}`}
                        </span>
                        {b.nearExpiry && <Badge tone="red">{t('nearExpiry')}</Badge>}
                      </li>
                    ))}
                </ul>
                <button type="button" className="btn btn-secondary shrink-0" aria-label={`${t('different')}: ${name(l.product)}`} onClick={() => setOpened([...opened, l.orderLineId])}>
                  {t('different')}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {l.batches.length === 0 && <p className="text-sm text-red-700">{t('noBatches')}</p>}
                {l.batches.map((b) => {
                  const rec = l.recommended.find((x) => x.batchId === b.batchId);
                  return (
                    <label key={b.batchId} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] p-2">
                      <span className="text-sm">
                        <span dir="ltr" className="block font-medium">
                          {b.batchNumber ?? '—'} {b.expiryDate && `· ${b.expiryDate}`}
                        </span>
                        <span className="muted">
                          {t('available', { n: b.available })} {rec && <Badge tone="green">★ {rec.quantity}</Badge>} {b.nearExpiry && <Badge tone="red">{t('nearExpiry')}</Badge>}
                        </span>
                      </span>
                      <input
                        className="field w-24 text-center"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={b.available}
                        value={d[b.batchId] ?? ''}
                        onChange={(e) => setDrafts({ ...drafts, [l.orderLineId]: { ...d, [b.batchId]: e.target.value } })}
                      />
                    </label>
                  );
                })}
                <div className="flex flex-wrap gap-2">
                  {l.batches.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy || !right}
                      onClick={() => run(async () => load(await put<View>(`/orders/${id}/lines/${l.orderLineId}/picks`, { picks: toPicks(d) }), l.orderLineId))}
                    >
                      {t('savePicks')} ({sum})
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" onClick={() => setReduce(r ? null : { lineId: l.orderLineId, qty: '', reason: 'not_found', note: '' })}>
                    {t('lessFound')}
                  </button>
                </div>
              </div>
            )}
            {isOpen && r && (
              <form className="grid grid-cols-2 items-end gap-2" onSubmit={(e) => e.preventDefault()}>
                <Field label={t('newQty')} type="number" min={0} max={l.quantity - 1} required value={r.qty} onChange={(e) => setReduce({ ...r, qty: e.target.value })} />
                <select className="field" aria-label={tO('reason')} value={r.reason} onChange={(e) => setReduce({ ...r, reason: e.target.value })}>
                  {REDUCE_REASONS.map((x) => (
                    <option key={x} value={x}>
                      {tR(x)}
                    </option>
                  ))}
                </select>
                {r.reason === 'other' && (
                  <div className="col-span-2">
                    <Field label={tO('reason')} required value={r.note} onChange={(e) => setReduce({ ...r, note: e.target.value })} />
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-primary col-span-2"
                  disabled={busy}
                  onClick={(e) =>
                    isFilled(e) &&
                    run(async () => {
                      const v = await post<View>(`/orders/${id}/lines/${l.orderLineId}/reduce`, { newQuantity: Number(r.qty), reason: r.reason, note: r.note || null });
                      setReduce(null);
                      load(v, l.orderLineId);
                      if (v.status !== 'preparing') router.replace(`/app/orders/${id}`);
                    })
                  }
                >
                  {tApp('save')}
                </button>
              </form>
            )}
          </Card>
        );
      })}
      <Card className="space-y-3">
        <ErrorBox error={error} />
        <p className="muted text-sm">{wrong.length ? t('notFull', { n: wrong.length }) : t('confirmHelp')}</p>
        <button
          type="button"
          className="btn btn-primary w-full text-lg"
          disabled={busy || wrong.length > 0 || view.status !== 'preparing'}
          onClick={() =>
            run(async () => {
              await post(`/orders/${id}/confirm-preparation`, { lines: view.lines.map((l) => ({ orderLineId: l.orderLineId, picks: toPicks(drafts[l.orderLineId] ?? {}) })) });
              router.replace(`/app/orders/${id}`);
            })
          }
        >
          ✓ {t('confirm')}
        </button>
        {/* C-111: the owner does not have to tell themselves */}
        {!me.isOwner && (
          <ReasonButton
            kind="orderProblem"
            label={`⚠ ${t('problem')}`}
            send={t('sendToManager')}
            className="btn btn-secondary w-full text-red-700"
            disabled={busy}
            onReason={(reason) =>
              void run(async () => {
                const { problems } = await post<{ problems: Problem[] }>(`/orders/${id}/problems`, { reason });
                setView((v) => v && { ...v, problems });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              })
            }
          />
        )}
        <div className="text-center">
          <button type="button" className="muted min-h-11 px-3 text-sm underline" disabled={busy} onClick={() => run(async () => { await post(`/orders/${id}/release-preparing`); router.replace('/app/orders'); })}>
            {t('release')}
          </button>
        </div>
      </Card>
      <Link href={`/app/orders/${id}`} className="btn btn-secondary">
        {tApp('back')}
      </Link>
    </div>
  );
}
