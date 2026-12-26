'use client';

import { useCallback, useEffect, useState } from 'react';
import { isStrengthOf, type AiUnavailable, type MatchVia, type ShortageAnswer, type ShortageItem, type ShortageProduct } from '@cosmo/shared';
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

// items: what was sent, in the same order. null for a photo.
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
  return { customerId: customer?.id ?? null, customerName: customer?.name ?? null, rows, unavailable: answer.unavailable, truncated: answer.truncated };
}

const key = (userId: string) => `cosmo.shortageList.${userId}`;

export function useReview(userId: string) {
  // undefined: not read from the browser yet
  const [review, set] = useState<Review | null | undefined>(undefined);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key(userId)) ?? 'null') as Review | null;
      set(saved && Array.isArray(saved.rows) && saved.rows.length ? saved : null);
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
