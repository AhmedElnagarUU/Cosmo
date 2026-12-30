'use client';

import { useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IMPORT_FIELDS, IMPORT_MAX_ROWS, matchHeaders, normalizeHeader, type ImportMode, type ImportReport } from '@cosmo/shared';
import { Link } from '@/i18n/navigation';
import { post } from '@/lib/api';
import { hasAnyRole, useMe } from '@/lib/me-context';
import { SheetError, downloadTemplate, readSheet, type OpenedSheet, type SheetRows } from '@/lib/product-sheet';
import { Badge, Card, ErrorBox, PageTitle } from '@/components/ui';

const storageKey = (headers: string[]) => `cosmo.importMapping.${headers.map(normalizeHeader).join('|')}`;

export default function ImportProductsPage() {
  const t = useTranslations('productImport');
  const tApp = useTranslations('app');
  const tP = useTranslations('products');
  const locale = useLocale();
  const { me } = useMe();
  const allowed = hasAnyRole(me, 'stock_manager');

  const [step, setStep] = useState<'file' | 'match' | 'preview' | 'done'>('file');
  const [fileName, setFileName] = useState('');
  const [opened, setOpened] = useState<OpenedSheet | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [sheet, setSheet] = useState<SheetRows | null>(null);
  const [mapping, setMapping] = useState<string[]>([]); // '' = ignore
  const [mode, setMode] = useState<ImportMode>('add');
  const [defaultType, setDefaultType] = useState<'medicine' | 'cosmetic'>('medicine');
  const [createMissing, setCreateMissing] = useState(true);
  const [skipBad, setSkipBad] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fileError, setFileError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const fieldOptions = useMemo(
    () => IMPORT_FIELDS.map((f) => ({ key: f.key as string, label: locale === 'ar' ? f.label.ar : f.label.en, required: f.required })),
    [locale],
  );
  const labelOf = (key: string | null) => (key ? (fieldOptions.find((o) => o.key === key)?.label ?? key) : t('wholeRow'));

  function applySheet(rows: SheetRows) {
    setSheet(rows);
    let initial: string[] = matchHeaders(rows.headers).map((k) => k ?? '');
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(rows.headers)) ?? 'null') as unknown;
      if (Array.isArray(saved) && saved.length === rows.headers.length) {
        const valid = new Set(fieldOptions.map((o) => o.key));
        const used = new Set<string>();
        initial = saved.map((k) => {
          if (typeof k !== 'string' || !valid.has(k) || used.has(k)) return '';
          used.add(k);
          return k;
        });
      }
    } catch {
      // ignore a broken saved mapping
    }
    setMapping(initial);
  }

  function sheetErrorText(e: SheetError) {
    if (e.code === 'too_big') return t('errTooBig', { mb: 5 });
    if (e.code === 'too_many_rows') return t('errTooMany', { max: IMPORT_MAX_ROWS });
    if (e.code === 'empty') return t('errEmpty');
    return t('errUnreadable');
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setFileError('');
    setError(null);
    setBusy(true);
    try {
      const o = await readSheet(file);
      setFileName(file.name);
      setOpened(o);
      const first = o.sheets[0]!;
      setSheetName(first);
      applySheet(o.read(first));
      setStep('match');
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

  function setColumn(i: number, key: string) {
    setMapping((m) => m.map((v, j) => (j === i ? key : v)));
  }

  const mappedKeys = new Set(mapping.filter(Boolean));
  // A simple sheet has no type column, so the person says once what is in it
  const needsType = !mappedKeys.has('productType');
  const missingRequired = IMPORT_FIELDS.filter((f) => f.required && !mappedKeys.has(f.key));

  function body(skip: boolean) {
    const rows = (sheet?.rows ?? []).map((r) => {
      const values: Record<string, string> = {};
      mapping.forEach((key, i) => {
        const v = r.cells[i];
        if (key && v) values[key] = v;
      });
      return { row: r.row, values };
    });
    return { fileName, mode, createMissingLists: createMissing, skipBadRows: skip, ...(needsType && { defaultType }), rows: rows.filter((r) => Object.keys(r.values).length > 0) };
  }

  async function check() {
    if (!sheet) return;
    setBusy(true);
    setError(null);
    try {
      localStorage.setItem(storageKey(sheet.headers), JSON.stringify(mapping));
    } catch {
      // storage may be unavailable
    }
    try {
      setReport(await post<ImportReport>('/products/import/preview', body(false)));
      setSkipBad(false);
      setStep('preview');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    setBusy(true);
    setError(null);
    try {
      const r = await post<ImportReport>('/products/import', body(skipBad));
      setReport(r);
      if (r.saved) setStep('done');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function restart() {
    setStep('file');
    setReport(null);
    setSheet(null);
    setOpened(null);
    setError(null);
  }

  if (!allowed) return <p className="muted py-6 text-center">{t('notAllowed')}</p>;

  const problems = report?.problems ?? [];
  const msg = (m: { en: string; ar: string }) => (locale === 'ar' ? m.ar : m.en);
  const sample = (i: number) => sheet?.rows[0]?.cells[i] ?? '';
  const newLists = report ? [...report.newLists.brands, ...report.newLists.categories, ...report.newLists.dosageForms] : [];

  const stepNames = ['stepFile', 'stepMatch', 'stepPreview'] as const;
  const stepIndex = step === 'file' ? 0 : step === 'match' ? 1 : 2;

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          <Link href="/app/products" className="btn btn-secondary">
            {t('backToProducts')}
          </Link>
        }
      >
        {t('title')}
      </PageTitle>

      <ol className="flex flex-wrap gap-2 text-sm">
        {stepNames.map((s, i) => (
          <li key={s}>
            <Badge tone={i === stepIndex ? 'accent' : 'gray'}>
              {i + 1}. {t(s)}
            </Badge>
          </li>
        ))}
      </ol>

      <ErrorBox error={error} />

      {step === 'file' && (
        <Card className="space-y-4">
          <p>{t('fileHelp', { max: IMPORT_MAX_ROWS })}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileInput} type="file" accept=".xlsx,.csv" className="field" disabled={busy} onChange={(e) => void chooseFile(e.target.files?.[0])} />
          </div>
          {busy && <p className="muted">{tApp('loading')}</p>}
          {fileError && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              {fileError}
            </div>
          )}
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => void downloadTemplate(locale)}>
              {t('downloadTemplate')}
            </button>
            <p className="muted mt-1 text-sm">{t('templateHelp')}</p>
          </div>
        </Card>
      )}

      {step === 'match' && opened && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold" dir="ltr">
                {fileName}
              </span>
              {sheet && (
                <span className="muted text-sm">
                  {t('rowsFound', { count: sheet.rows.length })}
                </span>
              )}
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
            {fileError && (
              <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
                {fileError}
              </div>
            )}
          </Card>

          {sheet && (
            <>
              <Card className="space-y-3">
                <h2 className="font-semibold">{t('matchTitle')}</h2>
                <p className="muted text-sm">{t('matchHelp')}</p>
                {missingRequired.length > 0 && (
                  <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {t('missingRequired')} {missingRequired.map((f) => (locale === 'ar' ? f.label.ar : f.label.en)).join('، ')}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-start">
                        <th className="p-2 text-start">{t('colSheet')}</th>
                        <th className="p-2 text-start">{t('colSample')}</th>
                        <th className="p-2 text-start">{t('colField')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.headers.map((h, i) => (
                        <tr key={i} className="border-t border-gray-200">
                          <td className="p-2 font-medium">{h || <span className="muted">—</span>}</td>
                          <td className="muted max-w-[14rem] truncate p-2" dir="auto">{sample(i)}</td>
                          <td className="p-2">
                            <select className="field" value={mapping[i] ?? ''} onChange={(e) => setColumn(i, e.target.value)} aria-label={h}>
                              <option value="">{t('ignore')}</option>
                              {fieldOptions.map((o) => (
                                <option key={o.key} value={o.key} disabled={mapping.some((m, j) => j !== i && m === o.key)}>
                                  {o.label}
                                  {o.required && ' *'}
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

              {needsType && (
                <Card className="space-y-2">
                  <h2 className="font-semibold">{t('typeTitle')}</h2>
                  <div className="flex gap-2">
                    {(['medicine', 'cosmetic'] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={defaultType === k} className={`btn flex-1 ${defaultType === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDefaultType(k)}>
                        {tP(k)}
                      </button>
                    ))}
                  </div>
                </Card>
              )}
              <Card className="space-y-3">
                <fieldset className="space-y-2">
                  <legend className="font-semibold">{t('modeTitle')}</legend>
                  {(['add', 'update'] as const).map((m) => (
                    <label key={m} className="flex items-start gap-2">
                      <input type="radio" name="mode" className="mt-1" checked={mode === m} onChange={() => setMode(m)} />
                      <span>
                        {t(m === 'add' ? 'modeAdd' : 'modeUpdate')}
                        <span className="muted block text-sm">{t(m === 'add' ? 'modeAddHelp' : 'modeUpdateHelp')}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />
                  {t('createMissing')}
                </label>
              </Card>

              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary" onClick={restart}>
                  {t('back')}
                </button>
                <button type="button" className="btn btn-primary" disabled={busy || mappedKeys.size === 0} onClick={() => void check()}>
                  {busy ? tApp('loading') : t('check')}
                </button>
              </div>
            </>
          )}
          {!sheet && (
            <button type="button" className="btn btn-secondary" onClick={restart}>
              {t('back')}
            </button>
          )}
        </div>
      )}

      {step === 'preview' && report && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="font-semibold">{t('previewTitle')}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['toAdd', report.counts.added, 'green'],
                  ['toUpdate', report.counts.updated, 'accent'],
                  ['exists', report.counts.exists, 'gray'],
                  ['withProblems', report.counts.problems, report.counts.problems ? 'red' : 'gray'],
                ] as const
              ).map(([k, n, tone]) => (
                <div key={k} className="space-y-1">
                  <div className="text-2xl font-bold" dir="ltr">
                    {n}
                  </div>
                  <Badge tone={tone}>{t(k)}</Badge>
                </div>
              ))}
            </div>
            {report.counts.exists > 0 && mode === 'add' && <p className="muted text-sm">{t('existsHelp')}</p>}
          </Card>

          {newLists.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-semibold">{t('newLists')}</h2>
              {(
                [
                  ['newBrands', report.newLists.brands],
                  ['newCategories', report.newLists.categories],
                  ['newDosageForms', report.newLists.dosageForms],
                ] as const
              ).map(
                ([k, items]) =>
                  items.length > 0 && (
                    <p key={k} className="text-sm">
                      <span className="font-medium">{t(k, { count: items.length })}:</span> {items.join('، ')}
                    </p>
                  ),
              )}
            </Card>
          )}

          {report.notices.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-semibold">{t('notices')}</h2>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                {report.notices.map((n, i) => (
                  <li key={i}>
                    {n.row ? (
                      <>
                        {t('row')} <span dir="ltr">{n.row}</span>:{' '}
                      </>
                    ) : null}
                    {msg(n.message)}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {problems.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-semibold">{t('problemsTitle', { count: problems.length })}</h2>
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className="p-2 text-start">{t('row')}</th>
                      <th className="p-2 text-start">{t('column')}</th>
                      <th className="p-2 text-start">{t('problem')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {problems.map((p, i) => (
                      <tr key={i} className="border-t border-gray-200">
                        <td className="p-2" dir="ltr">
                          {p.row}
                        </td>
                        <td className="p-2">{labelOf(p.field)}</td>
                        <td className="p-2">{msg(p.message)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted text-sm">{t('fixHelp')}</p>
            </Card>
          )}

          {problems.length > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={skipBad} onChange={(e) => setSkipBad(e.target.checked)} />
              {t('skipBad')}
            </label>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setStep('match')}>
              {t('back')}
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || (problems.length > 0 && !skipBad) || report.counts.added + report.counts.updated === 0} onClick={() => void doImport()}>
              {busy ? tApp('loading') : t('import')}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && report && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">{t('doneTitle')}</h2>
          <ul className="space-y-1">
            <li>
              {t('doneAdded')}: <strong dir="ltr">{report.counts.added}</strong>
            </li>
            <li>
              {t('doneUpdated')}: <strong dir="ltr">{report.counts.updated}</strong>
            </li>
            <li>
              {t('doneSkipped')}: <strong dir="ltr">{report.counts.problems + report.counts.exists}</strong>
            </li>
          </ul>
          <div className="flex gap-2">
            <Link href="/app/products" className="btn btn-primary">
              {t('backToProducts')}
            </Link>
            <button type="button" className="btn btn-secondary" onClick={restart}>
              {t('importAnother')}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
