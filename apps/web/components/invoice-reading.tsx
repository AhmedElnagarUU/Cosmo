'use client';

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { useTranslations } from 'next-intl';
import { INVOICE_MAX_LINES, compareTotals, fromPiasters, toPiasters, type AiUnavailable, type InvoiceReading, type ReadingProblem } from '@cosmo/shared';
import { ApiError, get, post } from '@/lib/api';
import { useName } from '@/lib/catalog';
import { InvoiceFileError, prepareInvoiceFile } from '@/lib/invoice-image';
import { isMoney, isQuantity, type EditLine, type ReadingInfo } from '@/lib/invoice-reading';
import { Card, ErrorBox, Field, Meta, Money } from './ui';
import { Icon } from './icon';
import { ProductPicker } from './product-picker';

// Keeps a printed value in its own direction inside an Arabic sentence, and a date on one line
const isolate = (v: string) => `\u2068${v.replace(/-/g, '\u2011')}\u2069`;
const isolated = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, isolate(v)]));

// A field with what is unclear about it, in words
export function MarkedField({ marks, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; marks: ReadingProblem[] }) {
  const t = useTranslations('invoiceReading');
  const id = useId();
  const fix = marks.some((m) => m.level === 'fix');
  return (
    <div className="min-w-0 space-y-1">
      <Field
        {...props}
        {...(marks.length > 0 && {
          className: `field border-2 ${fix ? 'border-red-600 dark:border-red-400' : 'border-[var(--color-accent)]'}`,
          'aria-invalid': fix || undefined,
          'aria-describedby': id,
        })}
      />
      {marks.length > 0 && (
        <div id={id} className="space-y-1">
          {marks.map((m) => (
            <p key={m.code} className={`flex gap-1.5 rounded-lg px-2 py-1 text-xs leading-5 ${m.level === 'fix' ? 'bg-[var(--soft-red)]' : 'bg-[var(--soft-peach)]'}`}>
              <Icon name="alert" size={16} className="mt-0.5" />
              <span className="min-w-0 break-words">
                <b>{t(m.level)}</b> {t(`problem.${m.code}`, isolated(m.values))}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReadInvoiceCard({
  receiptId,
  pages,
  typedLines,
  lineCount,
  onBusy,
  onRead,
}: {
  receiptId: string;
  pages: number;
  // Lines typed by hand before the first reading
  typedLines: number;
  lineCount: number;
  onBusy: (busy: boolean) => void;
  onRead: (r: InvoiceReading, replace: boolean) => void;
}) {
  const t = useTranslations('invoiceReading');
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  // null: allowed, or not known. Then the button is shown and the backend answers.
  const [unavailable, setUnavailable] = useState<AiUnavailable | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [question, setQuestion] = useState<File | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    get<{ available: boolean; reason: AiUnavailable | null }>('/ai/status')
      .then((s) => setUnavailable(s.available === false ? (s.reason ?? 'not_configured') : null))
      .catch(() => setUnavailable(null));
  }, []);

  async function read(file: File, replace: boolean) {
    setQuestion(null);
    setError(null);
    setWaiting(true);
    onBusy(true);
    try {
      const reading = await post<InvoiceReading>(`/receipts/${receiptId}/read-invoice`, await prepareInvoiceFile(file));
      if (!replace && lineCount + reading.lines.length > INVOICE_MAX_LINES) setError(t('tooManyLines', { max: INVOICE_MAX_LINES }));
      else onRead(reading, replace);
    } catch (e) {
      if (e instanceof InvoiceFileError) setError(t(e.reason));
      else if (e instanceof ApiError && ['off', 'not_configured', 'over_limit'].includes(String(e.details?.reason))) setUnavailable(e.details!.reason as AiUnavailable);
      else setError(e instanceof ApiError && e.status >= 500 ? t('failed') : e);
    } finally {
      setWaiting(false);
      onBusy(false);
    }
  }

  function chosen(input: HTMLInputElement) {
    const file = input.files?.[0];
    // The same file can be chosen again after an error
    input.value = '';
    if (!file) return;
    if (typedLines > 0) setQuestion(file);
    else void read(file, pages === 0);
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--soft-peach)]">
          <Icon name="invoice" />
        </span>
        <div className="min-w-0">
          <h2 className="font-bold">{t(pages ? 'anotherPage' : 'title')}</h2>
          <p className="muted text-sm">{t(pages ? 'anotherPageHelp' : 'help')}</p>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label={t('takePhoto')} onChange={(e) => chosen(e.target)} />
          <input ref={files} type="file" accept="image/*,application/pdf,.pdf" hidden aria-label={t('chooseFile')} onChange={(e) => chosen(e.target)} />
        </div>
      </div>

      {typeof error === 'string' ? (
        <p role="alert" className="rounded-lg bg-[var(--soft-red)] px-3 py-2 text-sm">
          {error}
        </p>
      ) : (
        <ErrorBox error={error} />
      )}

      {waiting ? (
        <div role="status" className="flex items-center gap-3 rounded-2xl bg-[var(--soft-blue)] p-3">
          <span aria-hidden className="size-6 shrink-0 animate-spin rounded-full border-[3px] border-[var(--brand-text)] border-t-transparent motion-reduce:animate-none" />
          <div>
            <p className="font-semibold">{t('waiting')}</p>
            <p className="text-sm">{t('waitingHelp')}</p>
          </div>
        </div>
      ) : question ? (
        <div role="group" aria-label={t('typedTitle', { count: typedLines })} className="space-y-2 rounded-2xl bg-[var(--soft-blue)] p-3">
          <p className="font-semibold">{t('typedTitle', { count: typedLines })}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className="btn btn-primary" onClick={() => read(question, false)}>
              {t('keepTyped')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => read(question, true)}>
              {t('replaceTyped')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setQuestion(null)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : unavailable ? (
        <p className="rounded-2xl bg-[var(--soft-blue)] p-3 text-sm">{t(`unavailable.${unavailable}`)}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`btn ${pages ? 'btn-secondary' : 'btn-accent'} grow sm:grow-0`} onClick={() => camera.current?.click()}>
              {t('takePhoto')}
            </button>
            <button type="button" className="btn btn-secondary grow sm:grow-0" onClick={() => files.current?.click()}>
              {t('chooseFile')}
            </button>
          </div>
          <p className="muted text-xs">{t('privacy')}</p>
        </>
      )}
    </Card>
  );
}

// Do the lines add up to the total on the paper? Counted again after every change.
export function TotalsNote({ reading, lines }: { reading: ReadingInfo; lines: EditLine[] }) {
  const t = useTranslations('invoiceReading');
  if (!isMoney(reading.total)) return <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{t('noTotal')}</p>;
  const c = compareTotals(
    lines.map((l) => ({ quantity: isQuantity(l.quantity) ? Number(l.quantity) : null, costPrice: isMoney(l.costPrice) ? l.costPrice.trim() : null })),
    reading.total.trim(),
  );
  const numbers = (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-sm">
      <dt>{t('invoiceTotal')}</dt>
      <dd className="font-semibold">
        <Money v={c.invoice} />
      </dd>
      <dt>{t('linesTotal')}</dt>
      <dd className="font-semibold">
        <Money v={c.lines} />
      </dd>
      {c.status !== 'same' && (
        <>
          <dt>{t('difference')}</dt>
          <dd className="font-semibold">
            <Money v={fromPiasters(Math.abs(toPiasters(c.invoice) - toPiasters(c.lines)))} />
          </dd>
        </>
      )}
      {c.status === 'different' && reading.tax && (
        <>
          <dt>{t('tax')}</dt>
          <dd>
            <Money v={reading.tax} />
          </dd>
        </>
      )}
      {c.status === 'different' && reading.discount && (
        <>
          <dt>{t('invoiceDiscount')}</dt>
          <dd>
            <Money v={reading.discount} />
          </dd>
        </>
      )}
    </dl>
  );
  return (
    <div role="status" className={`space-y-1.5 rounded-2xl p-3 ${c.status === 'different' ? 'bg-[var(--soft-red)]' : 'bg-[var(--soft-blue)]'}`}>
      <p className="flex gap-2 font-semibold">
        {c.status === 'different' && <Icon name="alert" size={20} className="mt-0.5" />}
        {t(`totals.${c.status}`)}
      </p>
      {numbers}
      {c.status === 'different' && (reading.tax || reading.discount) && <p className="text-sm">{t('taxHelp')}</p>}
    </div>
  );
}

// The top of a line from the invoice: the supplier's own words, and the product they mean
export function LineProduct({
  line,
  onPick,
  onSkip,
}: {
  line: EditLine;
  onPick: (p: { id: string; nameAr: string; nameEn: string; strength?: string | null; trackBatches?: boolean }) => void;
  onSkip: () => void;
}) {
  const t = useTranslations('invoiceReading');
  const name = useName();
  const [changing, setChanging] = useState(false);
  const source = line.source!;
  const choosing = !line.productId || changing;
  const others = source.candidates.filter((c) => c.id !== line.productId);
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="muted">{t('onInvoice')} </span>
        <bdi className="break-words font-medium">{source.text || t('noName')}</bdi>
      </p>
      {line.productId && (
        <div>
          <p className="font-semibold">
            <bdi>{name(line.product)}</bdi>
            {line.strength && (
              <span className="muted text-sm font-normal">
                {' '}
                <Meta items={[line.strength]} />
              </span>
            )}
          </p>
          {source.via === 'ai' && (
            <p className="mt-1 flex gap-1.5 rounded-lg bg-[var(--soft-peach)] px-2 py-1 text-xs leading-5">
              <Icon name="alert" size={16} className="mt-0.5" />
              <span>
                <b>{t('check')}</b> {t('aiMatch')}
              </span>
            </p>
          )}
        </div>
      )}
      {choosing && (
        <div role="group" aria-label={t('chooseProduct')} className="space-y-2 rounded-2xl bg-[var(--soft-blue)] p-3">
          <p className="font-semibold">{t('chooseProduct')}</p>
          {others.length > 0 && (
            <div className="space-y-2">
              {others.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="block w-full rounded-2xl bg-[var(--card)] px-3 py-2.5 text-start"
                  onClick={() => {
                    onPick(c);
                    setChanging(false);
                  }}
                >
                  <bdi className="font-medium">{name(c)}</bdi>
                  {c.strength && (
                    <span className="muted text-sm">
                      {' '}
                      <Meta items={[c.strength]} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          <ProductPicker
            placeholder={t('searchProduct')}
            onPick={(p) => {
              onPick(p);
              setChanging(false);
            }}
          />
          {!line.productId && <p className="text-xs">{t('notInCatalog')}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 text-sm">
        {line.productId && (
          <button type="button" className="min-h-9 underline" aria-expanded={changing} onClick={() => setChanging(!changing)}>
            {t(changing ? 'cancel' : 'changeProduct')}
          </button>
        )}
        <button type="button" className="min-h-9 text-red-700 underline dark:text-red-300" onClick={onSkip}>
          {t('skipLine')}
        </button>
      </div>
    </div>
  );
}
