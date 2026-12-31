'use client';

import { useCallback, useEffect, useState } from 'react';
import { SHORTAGE_MAX_ROWS, isStrengthOf, type AiUnavailable, type MatchVia, type ShortageAnswer, type ShortageItem, type ShortageProduct } from '@cosmo/shared';
import { saveXlsx } from './product-sheet';

// The review of a shortage list. It lives in this browser tab only, so a refresh does not lose the work.

export interface ReviewRow {
  id: number;
  // Where the row stands on the screen. It is fixed when the answer arrives, so a row never jumps while it is edited.
  group: 'check' | 'out' | 'found';
  written: string;
  text: string;
  quantity: number | null;
  // The quantity may be the strength of the product (ShortageItem.unsure)
  unsure: boolean;
  mustHave: boolean;
  via: MatchVia | null;
  product: ShortageProduct | null;
  candidates: ShortageProduct[];
  // The person chose this product or said it is correct. Only these names are remembered (C-97).
  confirmed: boolean;
  skipped: boolean;
}

export interface Review {
  customerId: string | null;
  customerName: string | null;
  rows: ReviewRow[];
  unavailable: AiUnavailable | null;
  truncated: boolean;
  // The words of a spoken list (C-121), or null
  heard: string | null;
}

export type RowState = 'skipped' | 'choose' | 'not_found' | 'out' | 'quantity' | 'ready';
export function stateOf(r: ReviewRow): RowState {
  if (r.skipped) return 'skipped';
  if (!r.product) return r.candidates.length ? 'choose' : 'not_found';
  if (!r.product.inStock) return 'out';
  return r.quantity === null ? 'quantity' : 'ready';
}
export const needsPerson = (r: ReviewRow) => ['choose', 'not_found', 'quantity'].includes(stateOf(r));

// "Concor 5" with the product "Concor, 5 mg": 5 is the strength, so the person writes the quantity
export const quantityFor = (r: Pick<ReviewRow, 'quantity' | 'unsure'>, p: ShortageProduct | null) => (r.unsure && isStrengthOf(r.quantity, p?.strength) ? null : r.quantity);

// items: what was sent, in the same order. null for a photo or a recording.
export function toReview(answer: ShortageAnswer, items: ShortageItem[] | null, customer: { id: string; name: string } | null): Review {
  const rows = answer.rows.map((r, id): ReviewRow => {
    const unsure = items?.[id]?.unsure ?? false;
    const row: ReviewRow = {
      id,
      group: 'found',
      written: items?.[id]?.written ?? r.text,
      text: r.text,
      quantity: quantityFor({ quantity: r.quantity, unsure }, r.product),
      unsure,
      mustHave: false,
      via: r.via,
      product: r.product,
      candidates: r.candidates,
      confirmed: false,
      skipped: false,
    };
    row.group = needsPerson(row) ? 'check' : stateOf(row) === 'out' ? 'out' : 'found';
    return row;
  });
  // Matches made by AI come first among the found ones, because they need a look
  const order = (r: ReviewRow) => (r.group === 'check' ? 0 : r.group === 'out' ? 1 : r.via === 'ai' ? 2 : 3);
  rows.sort((a, b) => order(a) - order(b) || a.id - b.id);
  return { customerId: customer?.id ?? null, customerName: customer?.name ?? null, rows, unavailable: answer.unavailable, truncated: answer.truncated, heard: answer.heard };
}

// "Say more products": the new rows join the review. What is already there stays as the person left it.
// truncated: rows were left out, because a list holds only so many.
export function appendReview(review: Review, more: Review): Review {
  const base = Math.max(-1, ...review.rows.map((r) => r.id)) + 1;
  const room = Math.max(0, SHORTAGE_MAX_ROWS - review.rows.length);
  // The id is the place in the recording: the first ones said are kept
  const kept = new Set(
    more.rows
      .map((r) => r.id)
      .sort((a, b) => a - b)
      .slice(0, room),
  );
  return {
    ...review,
    rows: [...review.rows, ...more.rows.filter((r) => kept.has(r.id)).map((r) => ({ ...r, id: base + r.id }))],
    unavailable: more.unavailable ?? review.unavailable,
    truncated: review.truncated || more.truncated || kept.size < more.rows.length,
    heard: [review.heard, more.heard].filter(Boolean).join('\n') || null,
  };
}

// A review kept in the browser tab, or null. One saved before ordering by voice has no "heard".
export function savedReview(json: string | null): Review | null {
  try {
    const saved = JSON.parse(json ?? 'null') as Review | null;
    return saved && Array.isArray(saved.rows) && saved.rows.length ? { ...saved, heard: saved.heard ?? null } : null;
  } catch {
    return null;
  }
}

const key = (userId: string) => `cosmo.shortageList.${userId}`;

export function useReview(userId: string) {
  // undefined: not read from the browser yet
  const [review, set] = useState<Review | null | undefined>(undefined);
  useEffect(() => {
    try {
      set(savedReview(sessionStorage.getItem(key(userId))));
    } catch {
      set(null);
    }
  }, [userId]);
  const setReview = useCallback(
    (next: Review | null) => {
      set(next);
      try {
        if (next) sessionStorage.setItem(key(userId), JSON.stringify(next));
        else sessionStorage.removeItem(key(userId));
      } catch {
        // Without storage the review still works until the page is closed
      }
    },
    [userId],
  );
  return [review, setReview] as const;
}

export const downloadShortageTemplate = (locale: string) =>
  saveXlsx([['Barcode / الباركود', 'Name / اسم المنتج', 'Quantity / الكمية']], 'cosmo-shortage-list.xlsx', locale === 'ar');
