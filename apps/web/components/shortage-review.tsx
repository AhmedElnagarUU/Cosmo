'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SHORTAGE_MAX_QUANTITY, SHORTAGE_MAX_ROWS, type ShortageAnswer, type ShortageProduct } from '@cosmo/shared';
import { useRouter } from '@/i18n/navigation';
import { ApiError, post } from '@/lib/api';
import { CART_MAX_LINES, useCart } from '@/lib/cart';
import { useName } from '@/lib/catalog';
import { useMe } from '@/lib/me-context';
import type { AudioFile } from '@/lib/recorder';
import { appendReview, needsPerson, quantityFor, stateOf, toReview, type Review, type ReviewRow, type RowState } from '@/lib/shortage-list';
import { CartConflict } from './cart-conflict';
import { Icon } from './icon';
import { ProductPicker } from './product-picker';
import { ProductVisual } from './product-visual';
import { Badge, Card, ErrorBox, Meta, PageTitle } from './ui';
import { VoiceRecorder } from './voice-recorder';

const STATES: Record<RowState, { text: 'sReady' | 'sChoose' | 'sNotFound' | 'sOut' | 'sQuantity' | 'sSkipped'; tone: 'green' | 'accent' | 'red' | 'gray' }> = {
  ready: { text: 'sReady', tone: 'green' },
  quantity: { text: 'sQuantity', tone: 'accent' },
  choose: { text: 'sChoose', tone: 'accent' },
  not_found: { text: 'sNotFound', tone: 'red' },
  out: { text: 'sOut', tone: 'gray' },
  skipped: { text: 'sSkipped', tone: 'gray' },
};

// The person checks every row here (C-93). Nothing leaves this screen except into the normal cart.
export function ShortageReview({ review, onChange }: { review: Review; onChange: (r: Review | null) => void }) {
  const t = useTranslations('shortageList');
  const tApp = useTranslations('app');
  const router = useRouter();
  const { me } = useMe();
  const { cart, addMany } = useCart(me.userId);
  const [asking, setAsking] = useState<'' | 'restart' | 'conflict'>('');
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saying, setSaying] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Rows can be edited while a recording is read, so the new rows join what is on the screen then
  const latest = useRef(review);
  latest.current = review;
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  async function sayMore(file: AudioFile) {
    setError(null);
    try {
      const answer = await post<ShortageAnswer>('/shortage-lists/match-voice', { customerId: review.customerId ?? undefined, file });
      if (shown.current) onChange(appendReview(latest.current, toReview(answer, null, null)));
    } catch (e) {
      if (shown.current) setError(e);
    }
  }
  // Words that were heard but could not be split into products
  const unsplit = error instanceof ApiError && typeof error.details?.heard === 'string' ? error.details.heard : null;

  const count = (...states: RowState[]) => review.rows.filter((r) => states.includes(stateOf(r))).length;
  const ready = count('ready');
  const left = review.rows.filter(needsPerson).length;

  const setRow = (id: number, patch: Partial<ReviewRow>) => {
    setFull(false);
    onChange({ ...review, rows: review.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  };

  async function addToCart(empty = false) {
    if (!empty && review.customerId && cart.lines.length && cart.customerId && cart.customerId !== review.customerId) return setAsking('conflict');
    setAsking('');
    const lines = review.rows.flatMap((r) =>
      stateOf(r) === 'ready' && r.product && r.quantity
        ? [{ productId: r.product.id, nameAr: r.product.nameAr, nameEn: r.product.nameEn, productType: r.product.productType, quantity: r.quantity, mustHave: r.mustHave }]
        : [],
    );
    if (!addMany(lines, { customerId: review.customerId ?? undefined, empty })) return setFull(true);
    setBusy(true);
    const names = review.rows.flatMap((r) => (r.confirmed && !r.skipped && r.product && r.text.trim() ? [{ text: r.text, productId: r.product.id }] : []));
    // Remembering only saves work next time, so the cart does not depend on it
    if (names.length) await post('/shortage-lists/confirm', { customerId: review.customerId ?? undefined, names }).catch(() => {});
    // Rows that still need the person stay for later
    const rest = review.rows.filter(needsPerson);
    onChange(rest.length ? { ...review, rows: rest.map((r) => ({ ...r, group: 'check' })), unavailable: null, truncated: false } : null);
    router.push('/app/cart');
  }

  const groups = [
    ['check', 'groupCheck'],
    ['out', 'groupOut'],
    ['found', 'groupFound'],
  ] as const;

  return (
    <div className="space-y-4">
      <PageTitle
        keep
        action={
          <button type="button" className="btn btn-secondary" disabled={busy || saying} onClick={() => setAsking('restart')}>
            {t('startAgain')}
          </button>
        }
      >
        {t('reviewTitle')}
      </PageTitle>
      {review.customerName && (
        <p className="font-medium">
          <bdi>{t('forCustomer', { name: review.customerName })}</bdi>
        </p>
      )}
      {asking === 'restart' && (
        <div role="alert" className="space-y-3 rounded-2xl bg-[var(--soft-peach)] p-3">
          <p className="font-semibold">{t('startAgainAsk')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary flex-1" onClick={() => onChange(null)}>
              {t('startAgainYes')}
            </button>
            <button type="button" className="btn btn-secondary flex-1" onClick={() => setAsking('')}>
              {tApp('cancel')}
            </button>
          </div>
        </div>
      )}

      {review.heard !== null && (
        <Card className="space-y-2">
          <p className="whitespace-pre-line break-words">
            <span className="font-semibold">{t('weHeard')}</span> <bdi>{review.heard}</bdi>
          </p>
          <p className="muted text-sm">{t('checkNumbers')}</p>
          <VoiceRecorder label={t('sayMore')} disabled={busy || review.rows.length >= SHORTAGE_MAX_ROWS} onBusy={setSaying} onRecorded={sayMore} />
          <ErrorBox error={error} />
          {unsplit && (
            <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">
              {t('heardNotAdded')} <bdi className="font-medium">{unsplit}</bdi>
            </p>
          )}
        </Card>
      )}

      <div role="status" className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['cCheck', left, 'bg-[var(--soft-peach)]'],
            ['cReady', ready, 'bg-green-100 text-green-900'],
            ['cOut', count('out'), 'bg-[var(--line)]'],
          ] as const
        ).map(([label, n, color]) => (
          <div key={label} className={`rounded-2xl px-1 py-2 ${color}`}>
            <div className="text-2xl font-bold">{n}</div>
            <div className="text-xs font-medium">{t(label)}</div>
          </div>
        ))}
      </div>
      {count('skipped') > 0 && (
        <p className="muted text-sm">
          {t('cSkipped')}: {count('skipped')}
        </p>
      )}
      {(review.unavailable === 'over_limit' || review.unavailable === 'failed') && <p className="rounded-2xl bg-[var(--soft-blue)] p-3 text-sm">{t(`note_${review.unavailable}`)}</p>}
      {review.truncated && <p className="rounded-2xl bg-[var(--soft-peach)] p-3 text-sm">{review.heard === null ? t('truncated', { max: review.rows.length }) : t('truncatedVoice', { max: SHORTAGE_MAX_ROWS })}</p>}

      {groups.map(([group, title]) => {
        const rows = review.rows.filter((r) => r.group === group);
        if (!rows.length) return null;
        return (
          <section key={group} className="space-y-2">
            <h2 className="font-bold">{t(title)}</h2>
            <ul className="space-y-3">
              {rows.map((r) => (
                <Row key={r.id} row={r} onChange={(patch) => setRow(r.id, patch)} />
              ))}
            </ul>
          </section>
        );
      })}

      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 md:bottom-4">
        <Card className="space-y-2 !shadow-[0_6px_24px_rgb(27_42_71/0.22)]">
          {asking === 'conflict' && (
            <CartConflict next={review.customerName ?? ''} onEmpty={() => void addToCart(true)} onKeep={() => setAsking('')} />
          )}
          {full && (
            <p role="alert" className="text-sm text-red-700">
              {t('cartFull', { max: CART_MAX_LINES })}
            </p>
          )}
          {left > 0 && ready > 0 && <p className="muted text-center text-xs">{t('leftOver', { n: left })}</p>}
          <button type="button" className="btn btn-primary w-full" disabled={busy || saying || ready === 0 || asking === 'conflict'} onClick={() => void addToCart()}>
            <Icon name="bag" size={20} /> {t('addToCart', { n: ready })}
          </button>
        </Card>
      </div>
    </div>
  );
}

function Row({ row: r, onChange }: { row: ReviewRow; onChange: (patch: Partial<ReviewRow>) => void }) {
  const t = useTranslations('shortageList');
  const tCatalog = useTranslations('catalog');
  const name = useName();
  const state = stateOf(r);
  const [changing, setChanging] = useState(false);
  const picking = !r.skipped && (!r.product || changing);
  const aiToCheck = r.via === 'ai' && !r.confirmed && !!r.product && !r.skipped;

  function choose(p: ShortageProduct) {
    onChange({ product: p, confirmed: true, via: null, skipped: false, quantity: quantityFor(r, p) });
    setChanging(false);
    // The button that was pressed is gone, so the keyboard and the screen reader go on from the row
    setTimeout(() => document.getElementById(`shortage-row-${r.id}`)?.focus({ preventScroll: true }));
  }

  return (
    <li id={`shortage-row-${r.id}`} tabIndex={-1} aria-label={t('rowLabel', { name: r.written })} className="outline-none">
      <Card className={`space-y-3 ${r.skipped ? 'opacity-70' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="muted min-w-0 break-words text-sm">
            {t('written')} <bdi className="font-medium text-[var(--text)]">{r.written}</bdi>
          </p>
          <span className="shrink-0">
            <Badge tone={STATES[state].tone}>{t(STATES[state].text)}</Badge>
          </span>
        </div>

        {r.product && !r.skipped && (
          <div className="flex items-center gap-3">
            <ProductVisual type={r.product.productType} size={26} className="h-12 w-12 rounded-2xl" />
            <div className="min-w-0 flex-1">
              <div className="break-words font-semibold">{name(r.product)}</div>
              <div className="muted text-xs">
                <Meta items={[r.product.strength]} />
              </div>
            </div>
            <button type="button" className="min-h-11 shrink-0 px-1 text-sm underline" aria-expanded={changing} onClick={() => setChanging(!changing)}>
              {changing ? t('close') : t('change')}
            </button>
          </div>
        )}
        {aiToCheck && !changing && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">{t('aiCheck')}</Badge>
            <button type="button" className="inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold underline" onClick={() => onChange({ confirmed: true })}>
              <Icon name="check" size={18} /> {t('aiRight')}
            </button>
          </div>
        )}

        {picking && (
          <div className="space-y-3">
            {r.candidates.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">{t('chooseHelp')}</legend>
                {r.candidates.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-[var(--line)] px-3 py-2 text-start hover:bg-black/5"
                    onClick={() => choose(p)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-medium">{name(p)}</span>
                      <span className="muted block text-xs">
                        <Meta items={[p.strength]} />
                      </span>
                    </span>
                    {!p.inStock && <Badge tone="gray">{tCatalog('outOfStock')}</Badge>}
                  </button>
                ))}
              </fieldset>
            )}
            <div className="space-y-1">
              <span className="text-sm font-medium">{t('searchByHand')}</span>
              <ProductPicker
                placeholder={tCatalog('search')}
                onPick={(p) => choose({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, productType: p.productType ?? 'medicine', strength: p.strength ?? null, inStock: p.inStock ?? false })}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {r.candidates.length > 0 && !r.product && (
                <button type="button" className="btn btn-secondary flex-1" onClick={() => onChange({ candidates: [] })}>
                  {t('noneOfThese')}
                </button>
              )}
              <button type="button" className="btn btn-secondary flex-1" onClick={() => { setChanging(false); onChange({ skipped: true }); }}>
                {t('skip')}
              </button>
            </div>
          </div>
        )}

        {r.skipped && (
          <button type="button" className="min-h-11 text-sm underline" onClick={() => onChange({ skipped: false })}>
            {t('undoSkip')}
          </button>
        )}
        {state === 'out' && !changing && <p className="muted text-sm">{t('notAdded')}</p>}

        {(state === 'ready' || state === 'quantity') && !changing && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1" dir="ltr">
              <button type="button" aria-label={t('less')} className="btn-round bg-[var(--line)]" disabled={(r.quantity ?? 1) <= 1} onClick={() => onChange({ quantity: Math.max(1, (r.quantity ?? 1) - 1), unsure: false })}>
                <Icon name="minus" size={18} />
              </button>
              <input
                className={`field w-20 !px-1 text-center ${state === 'quantity' ? '!border-2 !border-[#c2703a]' : ''}`}
                inputMode="numeric"
                aria-label={t('quantity')}
                aria-invalid={state === 'quantity' ? true : undefined}
                value={r.quantity ?? ''}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
                  const n = Math.min(SHORTAGE_MAX_QUANTITY, Number(digits));
                  onChange({ quantity: n >= 1 ? n : null, unsure: false });
                }}
              />
              <button type="button" aria-label={t('more')} className="btn-round bg-[var(--line)]" disabled={(r.quantity ?? 0) >= SHORTAGE_MAX_QUANTITY} onClick={() => onChange({ quantity: (r.quantity ?? 0) + 1, unsure: false })}>
                <Icon name="plus" size={18} />
              </button>
            </div>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" role="switch" className="h-5 w-5" checked={r.mustHave} onChange={(e) => onChange({ mustHave: e.target.checked })} />
              {t('mustHave')}
            </label>
          </div>
        )}
      </Card>
    </li>
  );
}
