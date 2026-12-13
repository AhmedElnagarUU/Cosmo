'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  SHORTAGE_FIELDS,
  SHORTAGE_MAX_ROWS,
  matchShortageHeaders,
  readQuantity,
  type ShortageFieldKey,
  type ShortageMatchResult,
  type ShortageProduct,
  type ShortageRowResult,
  type ReadShortageListResult,
} from '@cosmo/shared';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { hasAnyRole, useMe } from '@/lib/me-context';
import { useCart } from '@/lib/cart';
import { useName } from '@/lib/catalog';
import { SheetError, type OpenedSheet, type SheetRows } from '@/lib/product-sheet';
import { downloadShortageTemplate, readShortageSheet } from '@/lib/shortage-sheet';
import { Badge, Card, ErrorBox, PageTitle } from '@/components/ui';
import { ProductPicker } from '@/components/product-picker';
import { ShortageListReader } from '@/components/shortage-list-reader';

// One row on the review screen. The sheet itself is only in memory and is never kept (C-96).
interface ReviewRow {
  r: ShortageRowResult;
  product: ShortageProduct | null;
  quantity: number;
  mustHave: boolean;
  skip: boolean;
  picked: boolean; // the person chose or fixed the product here
  fixing: boolean;
}

type Shown = 'found' | 'choose' | 'not_found' | 'out_of_stock' | 'skipped';
const shownOf = (x: ReviewRow): Shown => (x.skip ? 'skipped' : x.product ? (x.product.inStock ? 'found' : 'out_of_stock') : x.r.status === 'choose' ? 'choose' : 'not_found');
const TONE = { found: 'green', choose: 'teal', not_found: 'red', out_of_stock: 'red', skipped: 'gray' } as const;

// CUS-17, SAL-06: a shortage list becomes a cart. Nothing is ordered until the order is placed (C-93).
export default function ShortageListPage() {
  const t = useTranslations('shortage');
  const tApp = useTranslations('app');
  const locale = useLocale();
  const name = useName();
  const router = useRouter();
  const { me } = useMe();
  const isCustomer = me.userType === 'customer';
  const allowed = isCustomer || hasAnyRole(me, 'sales');
  const { cart, save } = useCart(me.userId);
  const customers = useLoad(() => (isCustomer ? Promise.resolve({ items: [] }) : get<{ items: Array<{ id: string; businessName: string }> }>('/customers?limit=100')));
  const [customerId, setCustomerId] = useState<string>('');
  const chosenCustomer = isCustomer ? 'me' : customerId || cart.customerId || '';

  const [step, setStep] = useState<'file' | 'columns' | 'review'>('file');
  const [fileName, setFileName] = useState('');
  const [opened, setOpened] = useState<OpenedSheet | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [sheet, setSheet] = useState<SheetRows | null>(null);
  const [mapping, setMapping] = useState<Array<ShortageFieldKey | ''>>([]);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fileError, setFileError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [aiInfo, setAiInfo] = useState<ShortageMatchResult['ai'] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const label = (k: ShortageFieldKey) => {
    const f = SHORTAGE_FIELDS.find((x) => x.key === k)!;
    return locale === 'ar' ? f.label.ar : f.label.en;
  };

  function sheetErrorText(e: SheetError) {
    if (e.code === 'too_big') return t('errTooBig', { mb: 2 });
    if (e.code === 'too_many_rows') return t('errTooMany', { max: SHORTAGE_MAX_ROWS });
    if (e.code === 'empty') return t('errEmpty');
    return t('errUnreadable');
  }

  function applySheet(s: SheetRows) {
    setSheet(s);
    setMapping(matchShortageHeaders(s.headers).map((k) => k ?? ''));
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setFileError('');
    setError(null);
    setBusy(true);
    try {
      const o = await readShortageSheet(file);
      setFileName(file.name);
      setOpened(o);
      const first = o.sheets[0]!;
      setSheetName(first);
      applySheet(o.read(first));
      setStep('columns');
    } catch (e) {
      setOpened(null);
      setFileError(e instanceof SheetError ? sheetErrorText(e) : t('errUnreadable'));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  function changeSheet(s: string) {
    if (!opened) return;
    setFileError('');
    try {
      setSheetName(s);
      applySheet(opened.read(s));
    } catch (e) {
      setSheet(null);
      setMapping([]);
      setFileError(e instanceof SheetError ? sheetErrorText(e) : t('errUnreadable'));
    }
  }

  const col = (k: ShortageFieldKey) => mapping.indexOf(k);
  const canMatch = (col('name') >= 0 || col('barcode') >= 0) && !!chosenCustomer;

  async function matchRows() {
    if (!sheet) return;
    const cell = (cells: string[], k: ShortageFieldKey) => (col(k) >= 0 ? (cells[col(k)] ?? '').trim() : '');
    const sent = sheet.rows
      .map((r) => ({
        row: r.row,
        name: cell(r.cells, 'name').slice(0, 200),
        barcode: cell(r.cells, 'barcode').slice(0, 50),
        quantity: readQuantity(cell(r.cells, 'quantity')),
      }))
      .filter((r) => r.name || r.barcode);
    if (!sent.length) {
      setFileError(t('errEmpty'));
      return;
    }
    await sendRows(sent);
  }

  // Step 2: rows read from a photo or pasted text go to the same matching request as a sheet
  async function readRows(read: ReadShortageListResult) {
    setFileError('');
    setTruncated(read.truncated);
    if (!read.rows.length) {
      setFileError(t('errNothingRead'));
      return;
    }
    await sendRows(read.rows);
  }

  async function sendRows(sent: Array<{ row: number; name: string; barcode: string; quantity: number | null }>) {
    setBusy(true);
    setError(null);
    try {
      const result = await post<ShortageMatchResult>('/shortage-lists/match', { ...(isCustomer ? {} : { customerId: chosenCustomer }), rows: sent });
      setAiInfo(result.ai ?? null);
      setRows(result.rows.map((r) => ({ r, product: r.product, quantity: r.quantity ?? 1, mustHave: false, skip: false, picked: false, fixing: false })));
      setStep('review');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const setRow = (i: number, patch: Partial<ReviewRow>) => setRows((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const ready = rows.filter((x) => shownOf(x) === 'found');
  const counts = rows.reduce<Record<Shown, number>>((c, x) => ({ ...c, [shownOf(x)]: c[shownOf(x)] + 1 }), { found: 0, choose: 0, not_found: 0, out_of_stock: 0, skipped: 0 });

  async function addToCart() {
    setBusy(true);
    setError(null);
    try {
      // Remember the names the person confirmed for this customer (C-97). A barcode or a name
      // already remembered needs nothing new.
      const choices = ready
        .filter((x) => x.r.name && (x.picked || x.r.matchedBy === 'name' || x.r.matchedBy === 'search' || x.r.matchedBy === 'ai'))
        .map((x) => ({ name: x.r.name, productId: x.product!.id }));
      if (choices.length) await post('/shortage-lists/confirm', { ...(isCustomer ? {} : { customerId: chosenCustomer }), choices });

      // Into the normal cart: the same product twice adds up; "must have" stays if either row has it
      const lines = [...cart.lines];
      for (const x of ready) {
        const p = x.product!;
        const at = lines.findIndex((l) => l.productId === p.id);
        if (at >= 0) lines[at] = { ...lines[at]!, quantity: lines[at]!.quantity + x.quantity, mustHave: lines[at]!.mustHave || x.mustHave };
        else lines.push({ productId: p.id, nameAr: p.nameAr, nameEn: p.nameEn, quantity: x.quantity, mustHave: x.mustHave });
      }
      save({ ...cart, ...(isCustomer ? {} : { customerId: chosenCustomer }), lines: lines.slice(0, 200) });
      router.push('/app/cart');
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  function restart() {
    setStep('file');
    setSheet(null);
    setOpened(null);
    setRows([]);
    setError(null);
    setFileError('');
    setTruncated(false);
  }

  if (!allowed) return <p className="muted py-6 text-center">{t('notAllowed')}</p>;

  const stepNames = ['stepFile', 'stepColumns', 'stepReview'] as const;
  const stepIndex = step === 'file' ? 0 : step === 'columns' ? 1 : 2;
  const fileErrorBox = fileError && (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {fileError}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          <Link href="/app/cart" className="btn btn-secondary">
            {t('backToCart')}
          </Link>
        }
      >
        {t('title')}
      </PageTitle>

      <ol className="flex flex-wrap gap-2 text-sm">
        {stepNames.map((s, i) => (
          <li key={s}>
            <Badge tone={i === stepIndex ? 'teal' : 'gray'}>
              {i + 1}. {t(s)}
            </Badge>
          </li>
        ))}
      </ol>

      <ErrorBox error={error} />

      {!isCustomer && step !== 'review' && (
        <Card className="space-y-1">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('customer')}</span>
            <select className="field" value={chosenCustomer} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">…</option>
              {customers.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.businessName}
                </option>
              ))}
            </select>
          </label>
          <p className="muted text-sm">{t('customerHelp')}</p>
        </Card>
      )}

      {step === 'file' && (
        <Card className="space-y-4">
          <p>{t('fileHelp', { max: SHORTAGE_MAX_ROWS })}</p>
          <input ref={fileInput} type="file" accept=".xlsx,.csv" className="field" disabled={busy} onChange={(e) => void chooseFile(e.target.files?.[0])} />
          {busy && <p className="muted">{tApp('loading')}</p>}
          {fileErrorBox}
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => void downloadShortageTemplate(locale)}>
              {t('downloadTemplate')}
            </button>
            <p className="muted mt-1 text-sm">{t('templateHelp')}</p>
          </div>
          <p className="muted text-sm">{t('privacy')}</p>
        </Card>
      )}

      {step === 'file' && chosenCustomer && (
        <Card className="space-y-3">
          <h2 className="font-bold">{t('orPhotoOrText')}</h2>
          <ShortageListReader hideWhenUnavailable onRows={(read) => void readRows(read)} />
        </Card>
      )}

      {step === 'columns' && opened && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold" dir="ltr">
                {fileName}
              </span>
              {sheet && <span className="muted text-sm">{t('rowsFound', { count: sheet.rows.length })}</span>}
            </div>
            {opened.sheets.length > 1 && (
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t('chooseSheet')}</span>
                <select className="field" value={sheetName} onChange={(e) => changeSheet(e.target.value)}>
                  {opened.sheets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {fileErrorBox}
          </Card>

          {sheet && (
            <Card className="space-y-3">
              <h2 className="font-semibold">{t('columnsTitle')}</h2>
              <p className="muted text-sm">{t('columnsHelp')}</p>
              {col('name') < 0 && col('barcode') < 0 && (
                <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {t('needNameOrBarcode')}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className="p-2 text-start">{t('colSheet')}</th>
                      <th className="p-2 text-start">{t('colSample')}</th>
                      <th className="p-2 text-start">{t('colField')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.headers.map((h, i) => (
                      <tr key={i} className="border-t border-gray-200 dark:border-gray-700">
                        <td className="p-2 font-medium">{h || <span className="muted">—</span>}</td>
                        <td className="muted max-w-[14rem] truncate p-2" dir="auto">
                          {sheet.rows[0]?.cells[i] ?? ''}
                        </td>
                        <td className="p-2">
                          <select
                            className="field"
                            aria-label={h}
                            value={mapping[i] ?? ''}
                            onChange={(e) => setMapping((m) => m.map((v, j) => (j === i ? (e.target.value as ShortageFieldKey | '') : v)))}
                          >
                            <option value="">{t('ignore')}</option>
                            {SHORTAGE_FIELDS.map((f) => (
                              <option key={f.key} value={f.key} disabled={mapping.some((m, j) => j !== i && m === f.key)}>
                                {label(f.key)}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={restart}>
              {t('back')}
            </button>
            {sheet && (
              <button type="button" className="btn btn-primary" disabled={busy || !canMatch} onClick={() => void matchRows()}>
                {busy ? tApp('loading') : t('match')}
              </button>
            )}
          </div>
          {!chosenCustomer && <p className="muted text-sm">{t('chooseCustomer')}</p>}
        </div>
      )}

      {step === 'review' && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(['found', 'choose', 'not_found', 'out_of_stock', 'skipped'] as const).map((k) => (
                <div key={k} className="space-y-1">
                  <div className="text-2xl font-bold" dir="ltr">
                    {counts[k]}
                  </div>
                  <Badge tone={TONE[k]}>{t(`status.${k}`)}</Badge>
                </div>
              ))}
            </div>
            <p className="muted text-sm">{t('reviewHelp')}</p>
            {truncated && <p className="text-sm text-amber-800">{t('truncated', { max: SHORTAGE_MAX_ROWS })}</p>}
            {aiInfo?.used && <p className="text-sm">{t('aiUsed')}</p>}
            {aiInfo?.reason === 'limit_reached' && <p className="muted text-sm">{t('aiLimit')}</p>}
          </Card>

          <div className="space-y-2">
            {rows.map((x, i) => {
              const shown = shownOf(x);
              return (
                <Card key={i} className={`space-y-2 ${x.skip ? 'opacity-60' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="muted text-xs">
                        {t('row')} <span dir="ltr">{x.r.row}</span>
                        {x.r.barcode && (
                          <span dir="ltr">
                            {' '}
                            · {x.r.barcode}
                          </span>
                        )}
                      </div>
                      <div className="font-medium" dir="auto">
                        {x.r.name || '—'}
                      </div>
                    </div>
                    <Badge tone={TONE[shown]}>{t(`status.${shown}`)}</Badge>
                  </div>

                  {x.product && !x.skip && (
                    <div className="rounded-lg bg-black/5 px-3 py-2">
                      <div className="font-semibold">{name(x.product)}</div>
                      <div className="muted text-xs">
                        {x.product.packSize}
                        {x.product.barcode && <span dir="ltr"> · {x.product.barcode}</span>}
                        {!x.picked && x.r.matchedBy && <> · {t(`by.${x.r.matchedBy}`)}</>}
                      </div>
                      {!x.product.inStock && <p className="mt-1 text-sm text-red-700">{t('outOfStockNote')}</p>}
                    </div>
                  )}

                  {!x.product && !x.skip && x.r.candidates.length > 0 && (
                    <fieldset className="space-y-1">
                      <legend className="text-sm font-medium">{t('chooseOne')}</legend>
                      {x.r.candidates.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-start hover:bg-black/5 dark:border-gray-700"
                          onClick={() => setRow(i, { product: c, picked: true })}
                        >
                          <span>
                            <span className="font-medium">{name(c)}</span>
                            <span className="muted block text-xs">{c.packSize}</span>
                          </span>
                          {!c.inStock && <Badge tone="red">{t('status.out_of_stock')}</Badge>}
                        </button>
                      ))}
                    </fieldset>
                  )}

                  {!x.skip && (x.fixing || (!x.product && x.r.candidates.length === 0)) && (
                    <div className="space-y-1">
                      <span className="text-sm font-medium">{t('searchByHand')}</span>
                      <ProductPicker
                        placeholder="🔍"
                        onPick={(p) =>
                          setRow(i, {
                            product: { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, packSize: p.packSize, barcode: p.barcode, inStock: p.inStock ?? true },
                            picked: true,
                            fixing: false,
                          })
                        }
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    {shown === 'found' && (
                      <>
                        <label className="flex items-center gap-2">
                          <span className="text-sm">{t('quantity')}</span>
                          <input
                            className="field w-24 text-center"
                            type="number"
                            min={1}
                            dir="ltr"
                            value={x.quantity}
                            onChange={(e) => setRow(i, { quantity: Math.min(100_000, Math.max(1, Math.floor(Number(e.target.value) || 1))) })}
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={x.mustHave} onChange={(e) => setRow(i, { mustHave: e.target.checked })} />
                          {t('mustHave')}
                        </label>
                      </>
                    )}
                    {shown === 'found' && x.r.quantity === null && <span className="text-sm text-amber-700">{t('noQuantity')}</span>}
                    <span className="ms-auto flex gap-3 text-sm">
                      {!x.skip && x.product && (
                        <button type="button" className="underline" onClick={() => setRow(i, { fixing: !x.fixing })}>
                          {t('change')}
                        </button>
                      )}
                      {!x.skip && x.picked && (
                        <button type="button" className="underline" onClick={() => setRow(i, { product: x.r.product, picked: false, fixing: false })}>
                          {t('undo')}
                        </button>
                      )}
                      <button type="button" className={x.skip ? 'underline' : 'text-red-700 underline'} onClick={() => setRow(i, { skip: !x.skip, fixing: false })}>
                        {x.skip ? t('unskip') : t('skip')}
                      </button>
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="space-y-2">
            <p className="text-sm">{t('readyCount', { count: ready.length })}</p>
            <p className="muted text-sm">{t('nothingOrdered')}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary" onClick={restart}>
                {t('another')}
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || ready.length === 0} onClick={() => void addToCart()}>
                {busy ? tApp('loading') : t('addToCart', { count: ready.length })}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
