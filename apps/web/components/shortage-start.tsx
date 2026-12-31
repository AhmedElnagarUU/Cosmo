'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  IMPORT_MAX_FILE_BYTES,
  SHORTAGE_MAX_ROWS,
  detectShortageColumns,
  parseShortageText,
  readShortageRows,
  type AiStatus,
  type ShortageAnswer,
  type ShortageColumns,
  type ShortageItem,
} from '@cosmo/shared';
import { ApiError, get, post } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useMe } from '@/lib/me-context';
import { shrinkPhoto } from '@/lib/photo';
import { SheetError, readSheet, type OpenedSheet } from '@/lib/product-sheet';
import type { AudioFile } from '@/lib/recorder';
import { downloadShortageTemplate, toReview, type Review } from '@/lib/shortage-list';
import { useLoad } from '@/lib/use-load';
import { CartConflict } from './cart-conflict';
import { Icon, type IconName } from './icon';
import { Card, ErrorBox, PageTitle, Star } from './ui';
import { VoiceRecorder } from './voice-recorder';

function InputCard({ icon, title, help, children }: { icon: IconName; title: string; help: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--soft-blue)]">
          <Icon name={icon} size={26} />
        </span>
        <div className="min-w-0">
          <h2 className="font-bold">{title}</h2>
          <p className="muted text-sm">{help}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

// A button that opens the file or the camera of the device
function FileButton({ label, icon, accept, camera = false, disabled, primary = false, onFile }: { label: string; icon: IconName; accept: string; camera?: boolean; disabled: boolean; primary?: boolean; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={`btn flex-auto ${primary ? 'btn-primary' : 'btn-secondary'}`} disabled={disabled} onClick={() => input.current?.click()}>
        <Icon name={icon} size={20} /> {label}
      </button>
      <input
        ref={input}
        type="file"
        className="hidden"
        accept={accept}
        aria-label={label}
        {...(camera && { capture: 'environment' as const })}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

interface Opened {
  name: string;
  file: OpenedSheet;
  sheet: string;
  table: string[][];
  columns: ShortageColumns;
}

// The first screen: choose the customer (sales only), then say the list, or give a sheet, a photo, or text
export function ShortageStart({ onReview }: { onReview: (r: Review) => void }) {
  const t = useTranslations('shortageList');
  const locale = useLocale();
  const { me } = useMe();
  const isCustomer = me.userType === 'customer';
  const { cart, save } = useCart(me.userId);
  const customers = useLoad(() => (isCustomer ? Promise.resolve({ items: [] }) : get<{ items: Array<{ id: string; businessName: string }> }>('/customers?limit=100')));
  const status = useLoad(() => get<AiStatus>('/ai/status'));
  const [wanted, setWanted] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState<'' | 'reading' | 'readingPhoto' | 'voice'>('');
  const [error, setError] = useState<unknown>(null);
  const [problem, setProblem] = useState('');

  const nameOf = (id?: string | null) => customers.data?.items.find((c) => c.id === id)?.businessName;
  const customerId = isCustomer ? undefined : cart.customerId;
  const customer = customerId ? { id: customerId, name: nameOf(customerId) ?? '' } : null;
  const blocked = !!busy || (!isCustomer && !customerId) || !!wanted;

  function chooseCustomer(id: string) {
    if (cart.lines.length && cart.customerId && cart.customerId !== id) setWanted(id);
    else save({ ...cart, customerId: id || undefined });
  }

  async function run(kind: 'reading' | 'readingPhoto', fn: () => Promise<Review | null>) {
    setBusy(kind);
    setError(null);
    setProblem('');
    try {
      const review = await fn();
      if (review) return onReview(review);
    } catch (e) {
      setError(e);
    }
    setBusy('');
  }

  function match(items: ShortageItem[]) {
    if (items.length > SHORTAGE_MAX_ROWS) return setProblem(t('errTooMany', { n: items.length, max: SHORTAGE_MAX_ROWS }));
    void run('reading', async () => {
      const answer = await post<ShortageAnswer>('/shortage-lists/match', { customerId, rows: items.map((i) => ({ text: i.text, barcode: i.barcode, quantity: i.quantity })) });
      return toReview(answer, items, customer);
    });
  }

  function readText() {
    const items = parseShortageText(text);
    if (!items.length) return setProblem(t('errNoText'));
    match(items);
  }

  const readPhoto = (file: File) =>
    void run('readingPhoto', async () => {
      let photo;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        setProblem(t('errPhoto'));
        return null;
      }
      return toReview(await post<ShortageAnswer>('/shortage-lists/match-image', { customerId, file: photo }), null, customer);
    });

  async function readVoice(file: AudioFile) {
    setError(null);
    setProblem('');
    try {
      onReview(toReview(await post<ShortageAnswer>('/shortage-lists/match-voice', { customerId, file }), null, customer));
    } catch (e) {
      setError(e);
      // The words were heard but not split into products: they are not lost
      const heard = e instanceof ApiError ? e.details?.heard : undefined;
      if (typeof heard === 'string') {
        setText((before) => (before.trim() ? `${before}\n${heard}` : heard));
        setProblem(t('heardInBox'));
      }
    }
  }

  function showSheet(name: string, file: OpenedSheet, sheet: string) {
    const table = file.table(sheet);
    setOpened({ name, file, sheet, table, columns: detectShortageColumns(table) });
  }

  async function openSheet(file: File) {
    setBusy('reading');
    setError(null);
    setProblem('');
    try {
      const o = await readSheet(file);
      // Start with the first sheet that has something in it
      const first = o.sheets.find((s) => o.table(s).some((r) => r.some(Boolean)));
      if (!first) throw new SheetError('empty');
      showSheet(file.name, o, first);
      window.scrollTo({ top: 0 });
    } catch (e) {
      const code = e instanceof SheetError ? e.code : 'unreadable';
      setProblem(code === 'too_big' ? t('errTooBig', { mb: IMPORT_MAX_FILE_BYTES / 1024 / 1024 }) : code === 'empty' ? t('errEmpty') : t('errUnreadable'));
    } finally {
      setBusy('');
    }
  }

  const messages = (
    <>
      <ErrorBox error={error} />
      {problem && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {problem}
        </div>
      )}
      {/* The recorder says itself what it is doing */}
      {busy && busy !== 'voice' && (
        <Card>
          <p role="status" className="text-center font-medium">
            {t(busy)}
          </p>
        </Card>
      )}
    </>
  );

  if (opened) {
    return (
      <div className="space-y-4">
        <PageTitle keep>{t('columnsTitle')}</PageTitle>
        {messages}
        <SheetColumns
          opened={opened}
          busy={!!busy}
          onSheet={(s) => showSheet(opened.name, opened.file, s)}
          onColumns={(columns) => setOpened({ ...opened, columns })}
          onBack={() => {
            setOpened(null);
            setProblem('');
            setError(null);
          }}
          onContinue={match}
        />
      </div>
    );
  }

  const reason = status.data?.reason ?? (status.error ? 'failed' : null);
  const voiceReason = status.data?.voice.reason ?? (status.error ? 'failed' : null);
  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <p>{t('intro')}</p>
      {!isCustomer && (
        <Card className="space-y-3">
          <label className="block space-y-1">
            <span className="font-medium">
              {t('customer')}
              <Star />
            </span>
            <select className="field" value={wanted ?? cart.customerId ?? ''} disabled={!!busy} onChange={(e) => chooseCustomer(e.target.value)}>
              <option value="">…</option>
              {customers.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.businessName}
                </option>
              ))}
            </select>
          </label>
          <ErrorBox error={customers.error} />
          {!cart.customerId && !wanted && <p className="muted text-sm">{t('customerFirst')}</p>}
          {wanted && (
            <CartConflict
              current={nameOf(cart.customerId)}
              next={nameOf(wanted) ?? ''}
              onEmpty={() => {
                save({ paymentChoice: 'on_arrival', lines: [], customerId: wanted });
                setWanted(null);
              }}
              onKeep={() => setWanted(null)}
            />
          )}
        </Card>
      )}
      {messages}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {/* First, because it is the quickest way on a phone */}
        <div className="md:col-span-2">
          <InputCard icon="mic" title={t('voiceTitle')} help={t('voiceHelp')}>
            <p className="text-sm">
              {t.rich('voiceExample', {
                ar: (words) => (
                  <bdi lang="ar" className="font-medium">
                    {words}
                  </bdi>
                ),
              })}
            </p>
            {status.data?.voice.available ? (
              <VoiceRecorder primary label={t('record')} disabled={blocked} onBusy={(b) => setBusy(b ? 'voice' : '')} onRecorded={readVoice} />
            ) : (
              voiceReason && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t(`voice_${voiceReason}`)}</p>
            )}
          </InputCard>
        </div>
        <InputCard icon="sheet" title={t('sheetTitle')} help={t('sheetHelp', { max: SHORTAGE_MAX_ROWS })}>
          <div className="flex flex-wrap gap-2">
            <FileButton primary label={t('chooseSheet')} icon="sheet" accept=".xlsx,.csv" disabled={blocked} onFile={(f) => void openSheet(f)} />
            <button type="button" className="btn btn-secondary flex-auto" onClick={() => void downloadShortageTemplate(locale)}>
              {t('template')}
            </button>
          </div>
        </InputCard>
        <InputCard icon="camera" title={t('photoTitle')} help={t('photoHelp')}>
          {status.data?.available ? (
            <div className="flex flex-wrap gap-2">
              <FileButton primary camera label={t('takePhoto')} icon="camera" accept="image/*" disabled={blocked} onFile={readPhoto} />
              <FileButton label={t('choosePhoto')} icon="grid" accept="image/*" disabled={blocked} onFile={readPhoto} />
            </div>
          ) : (
            reason && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t(`photo_${reason}`)}</p>
          )}
        </InputCard>
        <div className="md:col-span-2">
          <InputCard icon="paste" title={t('textTitle')} help={t('textHelp')}>
            <textarea className="field" rows={5} dir="auto" aria-label={t('textLabel')} placeholder={t('textExample')} value={text} maxLength={60_000} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="btn btn-primary" disabled={blocked || !text.trim()} onClick={readText}>
              {t('readText')}
            </button>
          </InputCard>
        </div>
      </div>
      {status.data?.available && <p className="muted text-xs">{t('aiNote')}</p>}
    </div>
  );
}

const FIELDS = [
  ['name', 'colName'],
  ['quantity', 'colQuantity'],
  ['barcode', 'colBarcode'],
] as const;

// Shows which columns were found, and lets the person correct them
function SheetColumns({ opened, busy, onSheet, onColumns, onBack, onContinue }: { opened: Opened; busy: boolean; onSheet: (s: string) => void; onColumns: (c: ShortageColumns) => void; onBack: () => void; onContinue: (items: ShortageItem[]) => void }) {
  const t = useTranslations('shortageList');
  const { table, columns } = opened;
  const items = useMemo(() => readShortageRows(table, columns), [table, columns]);
  const width = Math.max(0, ...table.map((r) => r.length));
  // The row the checkbox is about: the one we found, or the first row that is not empty
  const [headerRow] = useState(() => new Map<string, number>());
  if (columns.headerRow !== null) headerRow.set(opened.sheet, columns.headerRow);
  const possible = headerRow.get(opened.sheet) ?? Math.max(0, table.findIndex((r) => r.some(Boolean)));

  const label = (c: number) => {
    const header = columns.headerRow === null ? '' : table[columns.headerRow]?.[c];
    const sample = table.slice((columns.headerRow ?? -1) + 1).find((r) => r[c])?.[c] ?? '';
    return `${header || t('column', { n: c + 1 })}${sample ? ` (${sample.slice(0, 30)})` : ''}`;
  };

  return (
    <>
      <Card className="space-y-3">
        <p className="flex flex-wrap items-center gap-x-3">
          <bdi className="min-w-0 break-all font-semibold">{opened.name}</bdi>
          <span className="muted text-sm">{t('rows', { n: items.length })}</span>
        </p>
        {opened.file.sheets.length > 1 && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('sheetName')}</span>
            <select className="field" value={opened.sheet} onChange={(e) => onSheet(e.target.value)}>
              {opened.file.sheets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="muted text-sm">{t('columnsHelp')}</p>
        <div className="grid gap-3 md:grid-cols-3">
          {FIELDS.map(([field, text]) => (
            <label key={field} className="block min-w-0 space-y-1">
              <span className="text-sm font-medium">{t(text)}</span>
              <select
                className="field"
                value={columns[field] ?? ''}
                onChange={(e) => {
                  const c = e.target.value === '' ? null : Number(e.target.value);
                  const next = { ...columns };
                  // One column has one meaning
                  for (const [f] of FIELDS) if (next[f] === c) next[f] = null;
                  onColumns({ ...next, [field]: c });
                }}
              >
                <option value="">{t('none')}</option>
                {Array.from({ length: width }, (_, c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={columns.headerRow !== null} onChange={(e) => onColumns({ ...columns, headerRow: e.target.checked ? possible : null })} />
          {t('headerRow', { n: possible + 1 })}
        </label>
      </Card>
      {columns.name === null && columns.barcode === null ? (
        <p role="alert" className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">
          {t('needName')}
        </p>
      ) : (
        <Card className="space-y-2">
          <h2 className="font-semibold">{t('preview')}</h2>
          <ul className="divide-y divide-[var(--line)]">
            {items.slice(0, 5).map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <bdi className="block break-words">{i.text || i.barcode}</bdi>
                  {i.text && i.barcode && <bdi className="muted block text-xs">{i.barcode}</bdi>}
                </span>
                <span className="shrink-0 font-semibold">{i.quantity ?? '؟'}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="flex gap-3">
        <button type="button" className="btn btn-secondary flex-1" disabled={busy} onClick={onBack}>
          {t('back')}
        </button>
        <button type="button" className="btn btn-primary flex-1" disabled={busy || !items.length} onClick={() => onContinue(items)}>
          {t('continue')}
        </button>
      </div>
    </>
  );
}
