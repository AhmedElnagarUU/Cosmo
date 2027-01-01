'use client';

import { use, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PAYMENT_METHODS, fromPiasters, toPiasters, type ReadingField } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { get, patch, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat, useName } from '@/lib/catalog';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle, Money, SelectField } from '@/components/ui';
import { PayBadge } from '@/components/pay-badge';
import { InvoicePayments, type InvoiceWithPayments } from '@/components/invoice-payments';
import { LineDiscount } from '@/components/line-discount';
import { QuickProduct } from '@/components/quick-product';
import { ProductPicker, type PickedProduct } from '@/components/product-picker';
import { LineProduct, MarkedField, ReadInvoiceCard, TotalsNote } from '@/components/invoice-reading';
import { addReading, isMoney, isQuantity, lineState, loadReadingForm, marksOf, namesToRemember, newKey, saveReadingForm, type EditLine, type ReadingInfo } from '@/lib/invoice-reading';

interface Line {
  productId: string;
  product: NonNullable<EditLine['product']>;
  trackBatches: boolean;
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number;
  costPrice: string;
  publicPrice: string | null;
  discountPercent: string | null;
  lineTotal?: string;
}
interface Receipt extends InvoiceWithPayments {
  receiptNumber: string | null;
  isOldDebt: boolean;
  cancelReason: string | null;
  supplierName: string;
  supplierInvoiceNumber: string | null;
  supplierInvoiceDate: string | null;
  createdBy: string | null;
  confirmedAt: string | null;
  lines: Line[];
}

const lineTotal = (l: EditLine) => {
  if (!isMoney(l.costPrice) || !isQuantity(l.quantity)) return 0;
  return toPiasters(l.costPrice.trim()) * Number(l.quantity);
};

// Medicines are bought by the discount from the public price, everything else by its cost (C-120)
const lineOf = (p: PickedProduct, quantity: string): EditLine => ({
  key: newKey(),
  productId: p.id,
  product: p,
  trackBatches: p.trackBatches ?? true,
  batchNumber: '',
  expiryDate: '',
  quantity,
  ...(p.productType === 'medicine' ? { costPrice: '', byDiscount: { publicPrice: p.publicPrice ?? '', percent: '' } } : { costPrice: p.costPrice ?? '' }),
});

// Editing a value also clears what was unclear about it
const patched = (l: EditLine, patch: Partial<EditLine>): EditLine => {
  const problems = l.source?.problems.filter((p) => !(p.field in patch) && !(p.code === 'line_total' && 'quantity' in patch));
  return { ...l, ...patch, ...(l.source && { source: { ...l.source, ...patch.source, problems: patch.source?.problems ?? problems! } }) };
};

const lineMarks = (l: EditLine, field: ReadingField) => marksOf(l).filter((p) => p.field === field);

// STK-01, STK-02: one receipt for the goods and the supplier's invoice (C-43).
// STK-20: the form can be filled from a photo or PDF of the invoice. The person checks it and confirms as usual (C-94).
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('receipts');
  const tr = useTranslations('invoiceReading');
  const tApp = useTranslations('app');
  const tM = useTranslations('methods');
  const name = useName();
  const fmt = useDateFormat();
  const { me } = useMe();
  const canEdit = may(me, 'suppliers.manage');
  const { data, error, setData, reload } = useLoad(() => get<Receipt>(`/receipts/${id}`), [id]);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [lines, setLines] = useState<EditLine[]>([]);
  const [paidNow, setPaidNow] = useState<{ choice: 'none' | 'all' | 'part'; amount: string; method: string }>({ choice: 'none', amount: '', method: 'cash' });
  const [reading, setReading] = useState<ReadingInfo | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [scanned, setScanned] = useState<PickedProduct | null>(null);
  const [busy, setBusy] = useState(false);

  function showSaved(r: Receipt) {
    setReading(null);
    setInvoiceNumber(r.supplierInvoiceNumber ?? '');
    setInvoiceDate(r.supplierInvoiceDate ?? '');
    setDueDate(r.dueDate ?? '');
    setLines(
      r.lines.map((l) => ({
        key: newKey(),
        productId: l.productId,
        product: l.product,
        trackBatches: l.trackBatches,
        batchNumber: l.batchNumber ?? '',
        expiryDate: l.expiryDate ?? '',
        quantity: String(l.quantity),
        costPrice: l.costPrice,
        ...(l.discountPercent !== null && { byDiscount: { publicPrice: l.publicPrice!, percent: String(Number(l.discountPercent)) } }),
      })),
    );
  }

  useEffect(() => {
    if (!data) return;
    // A reading that is not confirmed yet comes back after a refresh, with its marks
    const kept = canEdit && data.status === 'draft' ? loadReadingForm(me.userId, id) : null;
    if (!kept) {
      saveReadingForm(me.userId, id, null);
      showSaved(data);
      return;
    }
    setInvoiceNumber(kept.invoiceNumber);
    setInvoiceDate(kept.invoiceDate);
    setDueDate(kept.dueDate ?? '');
    setLines(kept.lines);
    setReading(kept.reading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (reading) saveReadingForm(me.userId, id, { invoiceNumber, invoiceDate, dueDate, lines, reading });
  }, [reading, invoiceNumber, invoiceDate, dueDate, lines, me.userId, id]);

  const body = () => ({
    supplierInvoiceNumber: invoiceNumber || null,
    supplierInvoiceDate: invoiceDate || null,
    dueDate: dueDate || null,
    lines: lines.map((l) => ({
      productId: l.productId,
      batchNumber: l.trackBatches ? l.batchNumber || null : null,
      expiryDate: l.trackBatches ? l.expiryDate || null : null,
      quantity: Number(l.quantity),
      ...(l.byDiscount ? { publicPrice: l.byDiscount.publicPrice.trim(), discountPercent: l.byDiscount.percent.trim() } : { costPrice: l.costPrice.trim() }),
    })),
  });

  async function run(fn: () => Promise<Receipt>) {
    setBusy(true);
    setActionError(null);
    setSaved(false);
    try {
      setData(await fn());
      setSaved(true);
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const editable = canEdit && data.status === 'draft';
  const total = lines.reduce((s, l) => s + lineTotal(l), 0);
  const tooMuch = paidNow.choice === 'part' && isMoney(paidNow.amount) && toPiasters(paidNow.amount.trim()) > total;
  const partMissing = paidNow.choice === 'part' && (!isMoney(paidNow.amount) || toPiasters(paidNow.amount.trim()) === 0 || tooMuch);
  // Sent with the confirmation, so the payment and the invoice are saved together
  const paid =
    paidNow.choice === 'none' || (paidNow.choice === 'all' && total === 0)
      ? undefined
      : { amount: paidNow.choice === 'all' ? fromPiasters(total) : paidNow.amount.trim(), method: paidNow.method };
  const addLine = (p: PickedProduct) => setLines((now) => [...now, lineOf(p, '')]);
  // One scan is one piece, as in other systems: the first adds the product, the next ones count on its last line.
  // The person can always type the quantity.
  const scanLine = (p: PickedProduct) => {
    setLines((now) => {
      const i = now.map((l) => l.productId).lastIndexOf(p.id);
      if (i < 0) return [...now, lineOf(p, '1')];
      return now.map((l, j) => (j === i ? patched(l, { quantity: String((isQuantity(l.quantity) ? Number(l.quantity) : 0) + 1) }) : l));
    });
    setScanned(p);
  };
  const setLine = (i: number, patchLine: Partial<EditLine>) => setLines(lines.map((l, j) => (j === i ? patched(l, patchLine) : l)));
  const marks = (field: ReadingField) => reading?.problems.filter((p) => p.field === field) ?? [];
  const clearMarks = (field: ReadingField) => setReading((x) => x && { ...x, problems: x.problems.filter((p) => p.field !== field) });

  const states = lines.map(lineState);
  const count = (state: string) => states.filter((x) => x === state).length;
  const openLines = states.filter((x) => x !== 'ok').length;
  const blocked = reading !== null && count('noProduct') + count('incomplete') > 0;
  // A draft can wait for its batches, but not for its products and numbers
  const cannotSave = reading !== null && lines.some((l) => !l.productId || !isQuantity(l.quantity) || !isMoney(l.costPrice));
  // Nothing is saved while a discount is not complete
  const priceMissing = lines.some((l) => l.byDiscount && !isMoney(l.costPrice));
  function goToNextLine() {
    const line = document.getElementById(`line-${lines[states.findIndex((x) => x !== 'ok')]?.key}`);
    line?.scrollIntoView({ block: 'center' });
    line?.focus({ preventScroll: true });
  }

  return (
    <div className="space-y-4">
      <PageTitle action={<PayBadge {...data} />}>
        {data.isOldDebt ? t('oldDebt') : (data.receiptNumber ?? t('new'))} · {data.supplierName}
      </PageTitle>
      <ErrorBox error={actionError} />
      {data.cancelReason && <p className="rounded-2xl bg-[var(--soft-red)] p-3 text-sm">{t('cancelReason', { reason: data.cancelReason })}</p>}
      {data.status === 'confirmed' && <InvoicePayments invoice={data} reload={reload} />}
      {saved && data.status === 'draft' && <p className="text-sm text-green-700">{t('saved')}</p>}

      {editable && (
        <ReadInvoiceCard
          receiptId={id}
          pages={reading?.pages ?? 0}
          typedLines={reading ? 0 : lines.length}
          lineCount={lines.length}
          onBusy={setWaiting}
          onRead={(r, replace) => {
            const next = addReading({ invoiceNumber, invoiceDate, lines, reading }, r, replace);
            setInvoiceNumber(next.invoiceNumber);
            setInvoiceDate(next.invoiceDate);
            setLines(next.lines);
            setReading(next.reading);
            setSaved(false);
          }}
        />
      )}

      {editable && reading && (
        <Card className="space-y-3">
          <h2 className="font-bold">{tr('reviewTitle')}</h2>
          <p className="text-sm">{tr('reviewHelp')}</p>
          <TotalsNote reading={reading} lines={lines} />
          {reading.matchingUnavailable && count('noProduct') > 0 && <p className="rounded-2xl bg-[var(--soft-blue)] p-3 text-sm">{tr('matchingUnavailable')}</p>}
          <div className="flex flex-wrap gap-2">
            {reading.pages > 1 && <Badge>{tr('pages', { count: reading.pages })}</Badge>}
            <Badge>{tr('lines', { count: lines.length })}</Badge>
            {count('noProduct') > 0 && <Badge tone="red">{tr('noProduct', { count: count('noProduct') })}</Badge>}
            {count('incomplete') > 0 && <Badge tone="red">{tr('incomplete', { count: count('incomplete') })}</Badge>}
            {count('check') > 0 && <Badge tone="accent">{tr('toCheck', { count: count('check') })}</Badge>}
            {openLines === 0 && <Badge tone="green">{tr('allClear')}</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            {openLines > 0 && (
              <button type="button" className="btn btn-primary" onClick={goToNextLine}>
                {tr('nextLine')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={waiting}
              onClick={() => {
                if (!confirm(tr('startAgainQuestion'))) return;
                saveReadingForm(me.userId, id, null);
                showSaved(data);
              }}
            >
              {tr('startAgain')}
            </button>
          </div>
          <p className="muted text-xs">{tr('keptHere')}</p>
        </Card>
      )}

      {/* While an invoice is being read, nothing is typed that the reading would replace */}
      {/* An old debt is an amount without products (C-119) */}
      {!data.isOldDebt && (
      <fieldset disabled={waiting} className="min-w-0 space-y-4 disabled:opacity-60">
        <Card className="grid gap-3 md:grid-cols-2">
          <MarkedField
            label={t('invoiceNumber')}
            dir="ltr"
            disabled={!editable}
            marks={marks('invoiceNumber')}
            value={invoiceNumber}
            onChange={(e) => {
              setInvoiceNumber(e.target.value);
              clearMarks('invoiceNumber');
            }}
          />
          <MarkedField
            label={t('invoiceDate')}
            type="date"
            disabled={!editable}
            marks={marks('invoiceDate')}
            value={invoiceDate}
            onChange={(e) => {
              setInvoiceDate(e.target.value);
              clearMarks('invoiceDate');
            }}
          />
          <Field label={t('dueDate')} type="date" disabled={!editable} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          {editable && reading && (
            <MarkedField
              label={tr('totalOnInvoice')}
              hint={tr('totalHint')}
              dir="ltr"
              inputMode="decimal"
              marks={marks('total')}
              value={reading.total}
              onChange={(e) => {
                const total = e.target.value;
                setReading((x) => x && { ...x, total });
                clearMarks('total');
              }}
            />
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold">{t('lines')}</h2>
          {editable && <ProductPicker placeholder={t('search')} canAdd={may(me, 'products.manage')} onPick={addLine} onScan={scanLine} />}
          {scanned && editable && (
            <div role="status" className="rounded-lg bg-[var(--soft-blue)] px-3 py-2">
              <p className="text-lg font-bold break-words">{name(scanned)}</p>
              <p>{t('scanned', { n: lines.reduce((a, l) => a + (l.productId === scanned.id && isQuantity(l.quantity) ? Number(l.quantity) : 0), 0) })}</p>
            </div>
          )}
          <div className="space-y-3">
            {lines.map((l, i) => (
              <div key={l.key} id={`line-${l.key}`} tabIndex={-1} className="space-y-2 rounded-lg border border-[var(--line)] p-3">
                {l.source ? (
                  <LineProduct
                    line={l}
                    onPick={(p) =>
                      setLine(i, {
                        productId: p.id,
                        product: p,
                        ...(p.productType === 'cosmetic' && { byDiscount: undefined }),
                        strength: p.strength,
                        trackBatches: p.trackBatches ?? true,
                        // Another product has its own batches, so that mark does not count any more
                          source: { ...l.source!, via: 'person', problems: l.source!.problems.filter((x) => x.code !== 'batch_differs') },
                      })
                    }
                    onSkip={() => setLines(lines.filter((_, j) => j !== i))}
                  />
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{name(l.product)}</span>
                    {editable && (
                      <button type="button" className="text-sm text-red-700 underline" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                        {t('remove')}
                      </button>
                    )}
                  </div>
                )}
                <div className={`grid gap-2 md:grid-cols-4 ${l.source ? 'min-[22rem]:grid-cols-2' : 'grid-cols-2'}`}>
                  {l.trackBatches ? (
                    <>
                      <MarkedField label={t('batch')} required dir="ltr" marks={lineMarks(l, 'batchNumber')} disabled={!editable} value={l.batchNumber} onChange={(e) => setLine(i, { batchNumber: e.target.value })} />
                      <MarkedField label={t('expiry')} required type="date" marks={lineMarks(l, 'expiryDate')} disabled={!editable} value={l.expiryDate} onChange={(e) => setLine(i, { expiryDate: e.target.value })} />
                    </>
                  ) : (
                    <p className={`muted self-center text-sm ${l.source ? 'min-[22rem]:col-span-2' : 'col-span-2'}`}>{t('noBatchNeeded')}</p>
                  )}
                  <MarkedField label={t('quantity')} required type="number" min={1} marks={lineMarks(l, 'quantity')} disabled={!editable} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                  {!l.byDiscount && (
                    <MarkedField label={t('cost')} required dir="ltr" inputMode="decimal" marks={lineMarks(l, 'costPrice')} disabled={!editable} value={l.costPrice} onChange={(e) => setLine(i, { costPrice: e.target.value })} />
                  )}
                </div>
                {l.product?.productType === 'medicine' && <LineDiscount line={l} disabled={!editable} onChange={(v) => setLine(i, v)} />}
                <div className="muted text-end text-sm">
                  {t('lineTotal')}: <span><Money v={fromPiasters(lineTotal(l))} /></span>
                </div>
                {l.source && states[i] === 'check' && (
                  <button
                    type="button"
                    className="btn btn-secondary w-full sm:w-auto"
                    onClick={() => setLine(i, { source: { ...l.source!, via: l.source!.via === 'ai' ? 'person' : l.source!.via, problems: [] } })}
                  >
                    {tr('lineChecked')}
                  </button>
                )}
              </div>
            ))}
          </div>
          {editable && may(me, 'products.manage') && <QuickProduct onAdded={addLine} />}
          <div className="flex justify-between border-t border-[var(--line)] pt-2 text-lg font-bold">
            <span>{t('total')}</span>
            <span dir="ltr">{editable ? fromPiasters(total) : data.totalAmount}</span>
          </div>
          {editable && reading && <TotalsNote reading={reading} lines={lines} />}
        </Card>
      </fieldset>
      )}

      {editable ? (
        <Card className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="font-bold">{t('paidNow')}</legend>
            <div className="flex flex-wrap gap-x-4">
              {(['none', 'all', 'part'] as const).map((c) => (
                <label key={c} className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="paidNow" className="h-5 w-5" checked={paidNow.choice === c} onChange={() => setPaidNow({ ...paidNow, choice: c })} />
                  {t(c === 'none' ? 'paidNone' : c === 'all' ? 'paidAll' : 'paidPart')}
                </label>
              ))}
            </div>
            {paidNow.choice !== 'none' && (
              <div className="grid gap-3 md:grid-cols-2">
                {paidNow.choice === 'part' && (
                  <Field label={t('paidAmount')} required dir="ltr" inputMode="decimal" value={paidNow.amount} onChange={(e) => setPaidNow({ ...paidNow, amount: e.target.value })} error={tooMuch ? t('paidTooMuch') : undefined} />
                )}
                <SelectField label={t('method')} value={paidNow.method} onChange={(e) => setPaidNow({ ...paidNow, method: e.target.value })}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {tM(m)}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
          </fieldset>
          {reading && <p className="font-semibold">{tr('confirmHelp')}</p>}
          <p className="muted text-sm">{t('confirmHelp')}</p>
          {blocked && (
            <p id="confirm-blocked" className="rounded-2xl bg-[var(--soft-red)] p-3 text-sm">
              {tr('blockedConfirm')}
            </p>
          )}
          {priceMissing && !blocked && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t('discountMissing')}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" disabled={busy || waiting || cannotSave || priceMissing} onClick={() => run(() => patch<Receipt>(`/receipts/${id}`, body()))}>
              {t('saveDraft')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || waiting || blocked || lines.length === 0 || partMissing || priceMissing}
              aria-describedby={blocked ? 'confirm-blocked' : undefined}
              onClick={() =>
                run(async () => {
                  await patch<Receipt>(`/receipts/${id}`, body());
                  const names = namesToRemember(lines);
                  const done = await post<Receipt>(`/receipts/${id}/confirm`, { ...(names.length && { names }), paid });
                  saveReadingForm(me.userId, id, null);
                  setReading(null);
                  return done;
                })
              }
            >
              {t('confirm')}
            </button>
          </div>
        </Card>
      ) : (
        data.confirmedAt && (
          <p className="muted text-sm">
            {t('savedOn', { date: fmt(data.confirmedAt, true) })} · {data.createdBy}
          </p>
        )
      )}
      <Link href="/app/receipts" className="btn btn-secondary">
        {tApp('back')}
      </Link>
    </div>
  );
}
