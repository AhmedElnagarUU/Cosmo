import type { AiUnavailable, MatchResult } from './matching';
import { fromPiasters, toPiasters } from './money';

// Checking what the LLM read from a supplier's invoice (docs/workflows/11-ai-assistance.md, part 2, C-94, C-95).
// Nothing the LLM says is trusted: every value is read again here, and anything unclear is marked, never fixed silently.

export const INVOICE_MAX_LINES = 500;

// What the LLM gives back: the values as printed, or null
export interface RawInvoiceLine {
  name: string | null;
  barcode: string | null;
  quantity: string | null;
  bonus: string | null;
  publicPrice: string | null;
  discount: string | null;
  unitCost: string | null;
  lineTotal: string | null;
  batch: string | null;
  expiry: string | null;
}
export interface RawInvoice {
  isInvoice: boolean;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  total: string | null;
  tax: string | null;
  discount: string | null;
  lines: RawInvoiceLine[];
}

export type ReadingField = 'invoiceNumber' | 'invoiceDate' | 'total' | 'quantity' | 'costPrice' | 'batchNumber' | 'expiryDate';
export type ReadingCode =
  | 'missing' // not on the invoice, or not readable
  | 'invalid' // printed, but not a whole number, money, or a real date
  | 'past' // an expiry date that is not in the future (C-55)
  | 'future' // an invoice date after today
  | 'far' // an expiry date more than ten years away
  | 'decimals' // "1.000" can mean one or one thousand
  | 'bonus' // free units are counted in the quantity (C-102)
  | 'bonus_unclear'
  | 'bonus_cost' // the cost is spread over the free units too (C-102)
  | 'free' // only free units on this line, so no cost
  | 'discount' // the cost is after a discount
  | 'before_discount' // the printed price is before the discount
  | 'calculated' // the cost was not clear, so it is the line total divided by the quantity
  | 'rounded'
  | 'line_total' // quantity x cost is not the printed line total
  | 'batch_differs' // this batch is already in stock with another expiry date
  | 'other_invoice'; // another page shows another invoice number. Set by the screen when it adds a page.

// fix: the value is missing or cannot be right. check: a value is filled in, but a person must look at it.
export interface ReadingProblem {
  field: ReadingField;
  code: ReadingCode;
  level: 'fix' | 'check';
  // Values for the sentence on the screen, for example what is printed on the paper
  values: Record<string, string>;
}

export interface CheckedLine {
  text: string;
  barcode: string | null;
  quantity: number | null;
  costPrice: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  // Only the month is printed, so the date is the last day of it
  monthOnly: boolean;
  problems: ReadingProblem[];
}
export interface CheckedInvoice {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  total: string | null;
  // Printed below the lines. They are shown to the person and never spread over the lines.
  tax: string | null;
  discount: string | null;
  problems: ReadingProblem[];
  lines: CheckedLine[];
  totals: TotalsCheck | null;
}

// The answer of POST /receipts/:id/read-invoice. A reading, not a saved change.
export interface InvoiceReading extends Omit<CheckedInvoice, 'lines'> {
  lines: Array<CheckedLine & { match: MatchResult }>;
  // Why the LLM did not help to choose products, or null
  matchingUnavailable: AiUnavailable | null;
}

const latin = (text: string) =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[٬،]/g, ',')
    .trim();
const clean = (text: string | null, max: number) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const printed = (text: string | null) => ({ printed: clean(text, 40) });

// "1,234.50", "١٬٢٣٤٫٥٠", "1.234,50" and "12,50" are all read. Anything else gives null.
export function readPrintedNumber(text: string | null): { value: number; decimals: number } | null {
  let s = latin(text ?? '').replace(/egp|l\.?e\.?|ج\.?\s?م\.?|جنيه/gi, '').replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dot = s.lastIndexOf('.');
  const comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  else s = s.replace(',', '.');
  if (!/^\d{1,10}(\.\d+)?$/.test(s)) return null;
  return { value: Number(s), decimals: s.split('.')[1]?.length ?? 0 };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Egyptian invoices print the day first. Only a month gives the last day of that month.
export function readPrintedDate(text: string | null): { date: string; monthOnly: boolean } | null {
  let s = latin(text ?? '').toLowerCase();
  MONTHS.forEach((m, i) => (s = s.replace(new RegExp(`${m}[a-z]*`), ` ${i + 1} `)));
  if (/^\d{6}$/.test(s)) s = `${s.slice(0, 2)}/${s.slice(2)}`;
  const parts = s.split(/\D+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts[0]!.length === 4) parts.reverse();
  const [y, m, d] = [...parts].reverse() as [string, string, string | undefined];
  if (![2, 4].includes(y.length) || m.length > 2 || (d && d.length > 2)) return null;
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const month = Number(m);
  if (year < 2000 || year > 2099 || month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = d ? Number(d) : last;
  if (day < 1 || day > last) return null;
  return { date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, monthOnly: !d };
}

const asMoney = (value: number) => fromPiasters(Math.round(value * 100));

export interface TotalsCheck {
  invoice: string;
  lines: string;
  difference: string;
  // rounding: less than one pound, and explained by unit costs that only have two decimals
  status: 'same' | 'rounding' | 'different';
}

// Do the lines add up to the invoice total? The screen asks again after every change.
export function compareTotals(lines: Array<{ quantity: number | null; costPrice: string | null }>, invoiceTotal: string): TotalsCheck {
  let sum = 0;
  let rounding = 0;
  for (const l of lines) {
    if (l.quantity === null || l.costPrice === null) continue;
    sum += toPiasters(l.costPrice) * l.quantity;
    rounding += l.quantity / 2;
  }
  const difference = sum - toPiasters(invoiceTotal);
  const off = Math.abs(difference);
  return {
    invoice: fromPiasters(toPiasters(invoiceTotal)),
    lines: fromPiasters(sum),
    difference: fromPiasters(difference),
    status: off === 0 ? 'same' : off < 100 && off <= rounding ? 'rounding' : 'different',
  };
}

// Rows with nothing in them are not lines
export const invoiceLines = (raw: RawInvoice) => raw.lines.filter((l) => [l.name, l.barcode, l.quantity, l.unitCost, l.lineTotal].some((v) => clean(v, 1)));

const MAX_QUANTITY = 10_000_000;
const isWhole = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_QUANTITY;

function checkLine(raw: RawInvoiceLine, today: string, tracked: boolean): CheckedLine {
  const problems: ReadingProblem[] = [];
  const mark = (field: ReadingField, code: ReadingCode, level: 'fix' | 'check', values: Record<string, string> = {}) => problems.push({ field, code, level, values });

  // Quantity. "10+1" means ten paid units and one free.
  const together = /^([\d.,\s]+)\+([\d.,\s]+)$/.exec(latin(raw.quantity ?? ''));
  const quantityText = together ? together[1]! : raw.quantity;
  const bonusText = together && !clean(raw.bonus, 1) ? together[2]! : raw.bonus;
  const q = readPrintedNumber(quantityText);
  const b = readPrintedNumber(bonusText);
  const paid = q && isWhole(q.value) ? q.value : null;
  const free = b && isWhole(b.value) ? b.value : 0;
  let quantity = paid === null ? null : paid + free;
  if (quantity === 0 || (quantity ?? 0) > MAX_QUANTITY) quantity = null;
  if (quantity === null) mark('quantity', clean(raw.quantity, 1) ? 'invalid' : 'missing', 'fix', printed(raw.quantity));
  else if (q!.decimals === 3) mark('quantity', 'decimals', 'check', printed(raw.quantity));
  if (quantity !== null && free > 0 && paid) mark('quantity', 'bonus', 'check', { paid: String(paid), free: String(free) });
  if (clean(bonusText, 1) && !(b && isWhole(b.value))) mark('quantity', 'bonus_unclear', 'check', printed(bonusText));

  // Unit cost: what the wholesaler really pays for one unit
  const unit = readPrintedNumber(raw.unitCost);
  const total = readPrintedNumber(raw.lineTotal);
  const publicPrice = readPrintedNumber(raw.publicPrice);
  const hasDiscount = /[1-9]/.test(latin(raw.discount ?? ''));
  const beforeDiscount = hasDiscount && !!unit && unit.value === publicPrice?.value;
  let cost: number | null = null;
  if (paid === 0 && free > 0) {
    mark('costPrice', 'free', 'fix');
  } else if (beforeDiscount && !(total && paid)) {
    mark('costPrice', 'before_discount', 'fix', printed(raw.unitCost));
  } else if (free > 0 && paid && (total || unit)) {
    cost = (total ? total.value : unit!.value * paid) / (paid + free);
    mark('costPrice', 'bonus_cost', 'check', { amount: asMoney(total ? total.value : unit!.value * paid), units: String(paid + free) });
  } else if (unit && !beforeDiscount) {
    cost = unit.value;
    if (unit.decimals > 2 && Math.abs(Math.round(cost * 100) - cost * 100) > 1e-6) mark('costPrice', 'rounded', 'check', printed(raw.unitCost));
  } else if (total && paid) {
    cost = total.value / paid;
    mark('costPrice', beforeDiscount ? 'before_discount' : 'calculated', 'check', beforeDiscount ? printed(raw.unitCost) : { total: asMoney(total.value) });
  } else {
    mark('costPrice', clean(raw.unitCost, 1) ? 'invalid' : 'missing', 'fix', printed(raw.unitCost));
  }
  if (unit && total && paid && !beforeDiscount) {
    // A unit cost with two decimals can be half a piaster off for each unit
    const counted = unit.value * paid;
    if (Math.abs(counted - total.value) * 100 > paid / 2 + 1) mark('costPrice', 'line_total', 'check', { printed: asMoney(total.value), counted: asMoney(counted) });
  }
  if (hasDiscount && cost !== null && !beforeDiscount) mark('costPrice', 'discount', 'check', printed(raw.discount));
  let costPrice = cost === null ? null : asMoney(cost);
  if (costPrice === '0.00') {
    costPrice = null;
    mark('costPrice', 'free', 'fix');
  }

  // Batch and expiry, only for products that track them (C-13)
  let batchNumber: string | null = null;
  let expiry: ReturnType<typeof readPrintedDate> = null;
  if (tracked) {
    batchNumber = latin(clean(raw.batch, 65)) || null;
    if (!batchNumber) mark('batchNumber', 'missing', 'fix');
    else if (batchNumber.length > 64) {
      mark('batchNumber', 'invalid', 'fix', printed(raw.batch));
      batchNumber = null;
    }
    expiry = readPrintedDate(raw.expiry);
    if (!expiry) mark('expiryDate', clean(raw.expiry, 1) ? 'invalid' : 'missing', 'fix', printed(raw.expiry));
    else if (expiry.date <= today) mark('expiryDate', 'past', 'fix', printed(raw.expiry));
    else if (Number(expiry.date.slice(0, 4)) - Number(today.slice(0, 4)) > 10) mark('expiryDate', 'far', 'check', printed(raw.expiry));
  }

  return {
    text: clean(raw.name, 300),
    barcode: latin(clean(raw.barcode, 64)) || null,
    quantity,
    costPrice,
    batchNumber,
    expiryDate: expiry?.date ?? null,
    monthOnly: expiry?.monthOnly ?? false,
    problems,
  };
}

// Every check on what the LLM read. isTracked says if the product of a line has batch tracking.
// Lines without a product count as tracked, so nothing is missed when the person chooses one.
export function checkInvoice(raw: RawInvoice, today: string, isTracked: (line: number) => boolean = () => true): CheckedInvoice {
  const problems: ReadingProblem[] = [];
  const mark = (field: ReadingField, code: ReadingCode, text: string | null) => problems.push({ field, code, level: 'check', values: printed(text) });

  // Always the same digits, so a number typed on a computer and one printed in Arabic digits are equal
  const invoiceNumber = latin(clean(raw.invoiceNumber, 100)) || null;
  if (!invoiceNumber) mark('invoiceNumber', 'missing', null);

  let invoiceDate = readPrintedDate(raw.invoiceDate);
  if (invoiceDate?.monthOnly) invoiceDate = null;
  if (!invoiceDate) mark('invoiceDate', clean(raw.invoiceDate, 1) ? 'invalid' : 'missing', raw.invoiceDate);
  else if (invoiceDate.date > today) mark('invoiceDate', 'future', raw.invoiceDate);

  const amount = (text: string | null) => {
    const n = readPrintedNumber(text);
    return n && n.value > 0 ? asMoney(n.value) : null;
  };
  const total = amount(raw.total);
  if (!total) mark('total', clean(raw.total, 1) ? 'invalid' : 'missing', raw.total);

  const lines = invoiceLines(raw).map((l, i) => checkLine(l, today, isTracked(i)));
  return {
    invoiceNumber,
    invoiceDate: invoiceDate?.date ?? null,
    total,
    tax: amount(raw.tax),
    discount: amount(raw.discount),
    problems,
    lines,
    totals: total ? compareTotals(lines, total) : null,
  };
}
