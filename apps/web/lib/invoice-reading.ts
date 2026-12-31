'use client';

import type { InvoiceReading, MatchedProduct, MatchVia, ReadingField, ReadingProblem } from '@cosmo/shared';
import { applyDiscount, isSupplierDiscount } from '@cosmo/shared';
import type { Named } from './catalog';

// The form of a receipt that was filled from an invoice, before it is saved (STK-20).
// It stays in this browser tab, so a refresh does not lose a reading that was paid for.

// What the invoice says about one line. Lines typed by hand do not have it.
export interface LineSource {
  text: string;
  via: MatchVia | 'person' | null;
  candidates: MatchedProduct[];
  problems: ReadingProblem[];
}
export interface EditLine {
  key: string;
  // Empty until the person chooses a product
  productId: string;
  product: (Named & { productType?: 'medicine' | 'cosmetic'; publicPrice?: string | null }) | null;
  strength?: string | null;
  trackBatches: boolean;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  costPrice: string;
  // Only when the cost is the public price minus the supplier's discount (C-120). costPrice then holds the result.
  byDiscount?: { publicPrice: string; percent: string };
  source?: LineSource;
}
export interface ReadingInfo {
  pages: number;
  // The total printed on the invoice. Only for comparing, it is not saved.
  total: string;
  tax: string | null;
  discount: string | null;
  problems: ReadingProblem[];
  matchingUnavailable: boolean;
}
export interface ReadingForm {
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  lines: EditLine[];
  reading: ReadingInfo | null;
}

let keys = 0;
export const newKey = () => `${Date.now().toString(36)}-${(keys += 1)}`;

const toLine = (l: InvoiceReading['lines'][number]): EditLine => ({
  key: newKey(),
  productId: l.match.product?.id ?? '',
  product: l.match.product,
  strength: l.match.product?.strength,
  trackBatches: l.match.product?.trackBatches ?? true,
  batchNumber: l.batchNumber ?? '',
  expiryDate: l.expiryDate ?? '',
  quantity: l.quantity === null ? '' : String(l.quantity),
  costPrice: l.costPrice ?? '',
  source: { text: l.text || l.barcode || '', via: l.match.via, candidates: l.match.candidates.slice(0, 3), problems: l.problems },
});

// Puts a reading in the form. Another page adds its lines and fills only the header values that are still empty.
export function addReading(form: ReadingForm, r: InvoiceReading, replace: boolean): ReadingForm {
  const old = replace ? null : form.reading;
  const problems: ReadingProblem[] = [];
  const header = (field: ReadingField, typed: string, read: string | null) => {
    if (typed && (!read || !replace)) {
      problems.push(...(old?.problems.filter((p) => p.field === field) ?? []));
      if (read && field === 'invoiceNumber' && read !== typed) problems.push({ field, code: 'other_invoice', level: 'check', values: { printed: read } });
      return typed;
    }
    problems.push(...r.problems.filter((p) => p.field === field));
    return read ?? '';
  };
  const invoiceNumber = header('invoiceNumber', form.invoiceNumber, r.invoiceNumber);
  const invoiceDate = header('invoiceDate', form.invoiceDate, r.invoiceDate);
  // The final total is on the last page, so the newest one wins
  const total = r.total ?? old?.total ?? '';
  if (!total) problems.push(...r.problems.filter((p) => p.field === 'total'));
  return {
    invoiceNumber,
    invoiceDate,
    lines: [...(replace ? [] : form.lines), ...r.lines.map(toLine)],
    reading: {
      pages: (old?.pages ?? 0) + 1,
      total,
      tax: r.tax ?? old?.tax ?? null,
      discount: r.discount ?? old?.discount ?? null,
      problems,
      matchingUnavailable: r.matchingUnavailable !== null || !!old?.matchingUnavailable,
    },
  };
}

export const isMoney = (v: string) => /^\d{1,10}(\.\d{1,2})?$/.test(v.trim());
// What one unit costs after the discount, only to show it. The backend calculates it again.
export const discountedCost = (d: { publicPrice: string; percent: string }) =>
  isMoney(d.publicPrice) && isSupplierDiscount(d.percent) ? applyDiscount(d.publicPrice.trim(), d.percent.trim()) : '';
export const isQuantity = (v: string) => /^\d{1,8}$/.test(v) && Number(v) > 0;

// Batch marks do not matter for a product without batch tracking
export const marksOf = (l: EditLine) => (l.source?.problems ?? []).filter((p) => l.trackBatches || (p.field !== 'batchNumber' && p.field !== 'expiryDate'));

export type LineState = 'noProduct' | 'incomplete' | 'check' | 'ok';
export function lineState(l: EditLine): LineState {
  if (!l.productId) return 'noProduct';
  const marks = marksOf(l);
  if (!isQuantity(l.quantity) || !isMoney(l.costPrice) || (l.trackBatches && (!l.batchNumber.trim() || !l.expiryDate)) || marks.some((p) => p.level === 'fix')) return 'incomplete';
  return marks.length || l.source?.via === 'ai' ? 'check' : 'ok';
}

// C-97: the names to remember. A name that was already remembered does not need to travel again.
export function namesToRemember(lines: EditLine[]) {
  const names: Array<{ text: string; productId: string }> = [];
  let size = 0;
  for (const l of lines) {
    if (!l.source?.text || !l.productId || l.source.via === 'remembered') continue;
    const name = { text: l.source.text, productId: l.productId };
    // The backend takes at most 100 KB. The names that do not fit are asked again next time.
    size += new TextEncoder().encode(JSON.stringify(name)).length + 1;
    if (size > 90_000) break;
    names.push(name);
  }
  return names;
}

const storageKey = (userId: string, receiptId: string) => `cosmo.invoiceReading.${userId}.${receiptId}`;

export function loadReadingForm(userId: string, receiptId: string): ReadingForm | null {
  try {
    const form = JSON.parse(sessionStorage.getItem(storageKey(userId, receiptId)) ?? 'null') as ReadingForm | null;
    return form?.reading && Array.isArray(form.lines) ? form : null;
  } catch {
    return null;
  }
}
export function saveReadingForm(userId: string, receiptId: string, form: ReadingForm | null) {
  try {
    if (form) sessionStorage.setItem(storageKey(userId, receiptId), JSON.stringify(form));
    else sessionStorage.removeItem(storageKey(userId, receiptId));
  } catch {
    // Private windows may refuse storage. The form still works until the page is closed.
  }
}
