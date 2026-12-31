'use client';

import { useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IMPORT_MAX_ROWS, OPENING_FIELDS, matchHeaders, normalizeHeader, openingCell, type OpeningProducts, type OpeningReport } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat, useName } from '@/lib/catalog';
import { SheetError, downloadOpeningSheet, readSheet, type OpenedSheet } from '@/lib/product-sheet';
import { ColumnMatch, SheetProblems } from '@/components/sheet-import';
import { Card, ErrorBox, Loading, PageTitle } from '@/components/ui';

const storageKey = (headers: string[]) => `cosmo.openingMapping.${headers.map(normalizeHeader).join('|')}`;
const LINES_SHOWN = 100;

// STK-24: what is on the shelves on the first day, from a sheet (C-116)
export default function OpeningStockPage() {
  const t = useTranslations('openingStock');
  const tI = useTranslations('productImport');
  const tApp = useTranslations('app');
  const locale = useLocale();
  const name = useName();
  const fmt = useDateFormat();
  const { me } = useMe();
  const allowed = may(me, 'stock.manage');
  const { data, error: loadError, reload } = useLoad(() => (allowed ? get<OpeningProducts>('/stock/opening/products') : Promise.resolve(null)), [allowed]);

  const [step, setStep] = useState<'file' | 'match' | 'preview' | 'done'>('file');
  const [fileName, setFileName] = useState('');
  const [opened, setOpened] = useState<OpenedSheet | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [mapping, setMapping] = useState<string[]>([]);
  const [report, setReport] = useState<OpeningReport | null>(null);
  const [empty, setEmpty] = useState(0);
  const [skipBad, setSkipBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fileError, setFileError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const options = useMemo(() => OPENING_FIELDS.map((f) => ({ key: f.key as string, label: locale === 'ar' ? f.label.ar : f.label.en, required: f.required })), [locale]);
  const labelOf = (key: string | null) => options.find((o) => o.key === key)?.label ?? tI('wholeRow');
  const table = useMemo(() => opened?.table(sheetName) ?? [], [opened, sheetName]);
  const headers = table[0] ?? [];
  // A quantity, and something that says which product it is
  const enough = (m: string[]) => m.includes('quantity') && ['barcode', 'nameAr', 'nameEn'].some((k) => m.includes(k));

  const errorText = (e: unknown) => {
    if (!(e instanceof SheetError)) return tI('errUnreadable');
    if (e.code === 'too_big') return tI('errTooBig', { mb: 5 });
    if (e.code === 'too_many_rows') return t('errTooMany', { max: IMPORT_MAX_ROWS });
    return tI(e.code === 'empty' ? 'errEmpty' : 'errUnreadable');
  };

  function mappingFor(head: string[]): string[] {
    const found = matchHeaders(head, OPENING_FIELDS).map((k) => k ?? '');
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(head)) ?? 'null') as unknown;
      const known = (k: unknown) => k === '' || options.some((o) => o.key === k);
      if (Array.isArray(saved) && saved.length === head.length && saved.every(known)) return saved as string[];
    } catch {
      // a broken or blocked storage: the names of the columns are enough
    }
    return found;
  }

  // Products without a quantity stay in the sheet, so a person can fill it part by part
  function rowsOf(cells: string[][], m: string[]) {
    let without = 0;
    const rows: Array<{ row: number; values: Record<string, string> }> = [];
    cells.slice(1).forEach((r, i) => {
      const values: Record<string, string> = {};
      m.forEach((key, c) => {
        if (key && r[c]) values[key] = r[c];
      });
      if (!Object.keys(values).length) return;
      if (['quantity', 'batchNumber', 'expiryDate'].some((k) => openingCell(values[k]))) rows.push({ row: i + 2, values });
      else without += 1;
    });
    if (rows.length > IMPORT_MAX_ROWS) throw new SheetError('too_many_rows', IMPORT_MAX_ROWS);
    return { rows, without };
  }

  async function check(cells: string[][], m: string[], file: string) {
    setFileError('');
    let read: ReturnType<typeof rowsOf>;
    try {
      read = rowsOf(cells, m);
    } catch (e) {
      return setFileError(errorText(e));
    }
    if (!read.rows.length) return setFileError(t('errNoQuantity'));
    setEmpty(read.without);
    setReport(await post<OpeningReport>('/stock/opening/preview', { fileName: file, skipBadRows: false, rows: read.rows }));
    setSkipBad(false);
    setStep('preview');
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      window.scrollTo({ top: 0 });
    }
  }

  const choose = (file: File | undefined) =>
    file &&
    run(async () => {
      setFileError('');
      try {
        const o = await readSheet(file);
        const first = o.sheets[0]!;
        const cells = o.table(first);
        const m = mappingFor(cells[0] ?? []);
        setOpened(o);
        setSheetName(first);
        setFileName(file.name);
        setMapping(m);
        // The columns are known: straight to the result. They can still be changed from there.
        if (o.sheets.length === 1 && enough(m)) await check(cells, m, file.name);
        else setStep('match');
      } catch (e) {
        if (!(e instanceof SheetError)) throw e;
        setFileError(errorText(e));
      } finally {
        if (fileInput.current) fileInput.current.value = '';
      }
    });

  const save = () =>
    run(async () => {
      const r = await post<OpeningReport>('/stock/opening', { fileName, skipBadRows: skipBad, rows: rowsOf(table, mapping).rows });
      setReport(r);
      if (r.saved) {
        setStep('done');
        await reload();
      }
    });

  function restart() {
    setStep('file');
    setReport(null);
    setOpened(null);
    setError(null);
    setFileError('');
  }

  if (!allowed) return <p className="muted py-6 text-center">{t('notAllowed')}</p>;
  if (loadError) return <ErrorBox error={loadError} />;
  if (!data) return <Loading />;

  const productCount = data.items.length;
  const problemBox = fileError && (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {fileError}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <ErrorBox error={error} />

      {step === 'file' && productCount === 0 && (
        <Card className="space-y-3">
          <p>{t(data.already ? 'allDone' : 'noProducts')}</p>
          <Link href={data.already ? '/app/products' : '/app/products/import'} className="btn btn-primary">
            {data.already ? tI('backToProducts') : tI('title')}
          </Link>
        </Card>
      )}

      {step === 'file' && productCount > 0 && (
        <>
          <p>{t('intro')}</p>
          <Card className="space-y-2">
            <h2 className="font-bold">1. {t('step1')}</h2>
            <p className="muted text-sm">{t('step1Help', { n: productCount })}</p>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => downloadOpeningSheet(data, locale))}>
              {t('download')}
            </button>
          </Card>
          <Card className="space-y-2">
            <h2 className="font-bold">2. {t('step2')}</h2>
            <p className="muted text-sm">{t('step2Help')}</p>
          </Card>
          <Card className="space-y-2">
            <h2 className="font-bold">3. {t('step3')}</h2>
            <p className="muted text-sm">{t('step3Help')}</p>
            <input ref={fileInput} type="file" accept=".xlsx,.csv" className="field" disabled={busy} aria-label={t('step3')} onChange={(e) => void choose(e.target.files?.[0])} />
            {busy && <p className="muted">{tApp('loading')}</p>}
            {problemBox}
          </Card>
          {data.already > 0 && <p className="muted text-sm">{t('alreadyHelp', { n: data.already })}</p>}
        </>
      )}

      {step === 'match' && opened && (
        <Card className="space-y-3">
          <h2 className="font-bold">{tI('matchTitle')}</h2>
          {opened.sheets.length > 1 && (
            <label className="block space-y-1">
              <span className="text-sm font-medium">{tI('chooseSheet')}</span>
              <select
                className="field"
                value={sheetName}
                onChange={(e) => {
                  setSheetName(e.target.value);
                  setMapping(mappingFor(opened.table(e.target.value)[0] ?? []));
                }}
              >
                {opened.sheets.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
          <p className="muted text-sm">{t('matchHelp')}</p>
          <ColumnMatch headers={headers} sample={table[1] ?? []} mapping={mapping} options={options} onChange={setMapping} />
          {problemBox}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !enough(mapping)}
              onClick={() =>
                void run(async () => {
                  try {
                    localStorage.setItem(storageKey(headers), JSON.stringify(mapping));
                  } catch {
                    // storage may be blocked
                  }
                  await check(table, mapping, fileName);
                })
              }
            >
              {tI('check')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={restart}>
              {tI('back')}
            </button>
          </div>
        </Card>
      )}

      {step === 'preview' && report && (
        <>
          <Card className="space-y-2">
            <p className="text-lg font-bold">{t('willAdd', { products: report.counts.products, units: report.counts.units })}</p>
            {empty > 0 && <p className="muted text-sm">{t('withoutQuantity', { n: empty })}</p>}
            {report.already.length > 0 && (
              <p className="text-sm">
                {t('alreadyRows', { n: new Set(report.already.map((a) => a.name.nameEn + a.name.nameAr)).size })}{' '}
                <span className="muted">{[...new Set(report.already.map((a) => name(a.name)))].slice(0, 5).join('، ')}{report.already.length > 5 && '…'}</span>
              </p>
            )}
          </Card>

          {report.problems.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-bold text-red-700">{tI('problemsTitle', { count: report.counts.problems })}</h2>
              <SheetProblems problems={report.problems} labelOf={labelOf} />
              <p className="muted text-sm">{tI('fixHelp')}</p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={skipBad} onChange={(e) => setSkipBad(e.target.checked)} />
                {tI('skipBad')}
              </label>
            </Card>
          )}

          {report.notices.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-bold">{tI('notices')}</h2>
              <SheetProblems problems={report.notices} labelOf={labelOf} />
            </Card>
          )}

          {report.lines.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-bold">{t('checkLines')}</h2>
              <ul className="divide-y divide-[var(--line)] text-sm">
                {report.lines.slice(0, LINES_SHOWN).map((l) => (
                  <li key={l.row} className="flex items-start justify-between gap-3 py-2">
                    <span>
                      <span className="font-medium">{name(l.name)}</span>
                      {l.packSize && <span className="muted"> · {l.packSize}</span>}
                      {l.batchNumber && (
                        <span className="muted block">
                          <bdi dir="ltr">{l.batchNumber}</bdi> · {t('expires', { date: fmt(l.expiryDate!) })}
                        </span>
                      )}
                    </span>
                    <b>{l.quantity}</b>
                  </li>
                ))}
              </ul>
              {report.lines.length > LINES_SHOWN && <p className="muted text-sm">{t('moreLines', { n: report.lines.length - LINES_SHOWN })}</p>}
            </Card>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy || report.counts.products === 0 || (report.counts.problems > 0 && !skipBad)} onClick={() => void save()}>
              {busy ? tApp('loading') : t('save')}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={restart}>
              {t('anotherFile')}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setStep('match')}>
              {t('columns')}
            </button>
          </div>
        </>
      )}

      {step === 'done' && report && (
        <Card className="space-y-3">
          <p role="status" className="text-lg font-bold">
            ✓ {report.counts.products > 0 ? t('added', { products: report.counts.products, units: report.counts.units }) : t('addedBefore')}
          </p>
          {productCount > 0 && <p className="muted text-sm">{t('stillWithout', { n: productCount })}</p>}
          <div className="flex flex-wrap gap-2">
            <Link href="/app/products" className="btn btn-primary">
              {tI('backToProducts')}
            </Link>
            {productCount > 0 && (
              <button type="button" className="btn btn-secondary" onClick={restart}>
                {t('anotherFile')}
              </button>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
