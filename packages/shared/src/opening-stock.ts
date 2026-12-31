import { z } from 'zod';
import { readPrintedDate } from './invoice-reading';
import { IMPORT_FIELDS, IMPORT_MAX_ROWS, cellText, type ImportProblem, type SheetField } from './product-import';

// Opening stock from a sheet (C-116, docs/workflows/15-opening-stock.md).
// The browser reads the sheet. The backend reads each cell with the readers below.

export type OpeningFieldKey = 'nameAr' | 'nameEn' | 'barcode' | 'packSize' | 'quantity' | 'batchNumber' | 'expiryDate';

const same = (key: 'nameAr' | 'nameEn' | 'barcode' | 'packSize') => ({ ...IMPORT_FIELDS.find((f) => f.key === key)!, key, required: false });

// Column order of the sheet to fill
export const OPENING_FIELDS: ReadonlyArray<SheetField<OpeningFieldKey>> = [
  same('nameAr'),
  same('nameEn'),
  same('barcode'),
  same('packSize'),
  { key: 'quantity', label: { en: 'Quantity', ar: 'الكمية' }, required: true, aliases: ['qty', 'count', 'stock', 'balance', 'on hand', 'opening stock', 'الرصيد', 'رصيد', 'العدد', 'المخزون', 'رصيد أول المدة', 'الكمية المتاحة'] },
  { key: 'batchNumber', label: { en: 'Batch number', ar: 'رقم التشغيلة' }, required: false, aliases: ['batch', 'batch no', 'lot', 'lot number', 'التشغيلة', 'تشغيلة', 'رقم التشغيله', 'الباتش', 'باتش'] },
  { key: 'expiryDate', label: { en: 'Expiry date', ar: 'تاريخ الصلاحية' }, required: false, aliases: ['expiry', 'exp', 'exp date', 'expiration date', 'الصلاحية', 'صلاحية', 'تاريخ الانتهاء', 'الانتهاء', 'تاريخ انتهاء الصلاحية'] },
];

// Written in the batch and expiry of a product that does not need them
export const NOT_NEEDED = '—';
export const openingCell = (v: string | undefined | null) => {
  const s = cellText(v);
  return /^[—–-]$/.test(s) ? '' : s;
};

// "1,200", "١٢٠٠", "12 box" -> 1200, 1200, 12. Parts of a unit and numbers below zero cannot be read.
export function readQuantity(v: string | undefined | null): number | null | undefined {
  const s = openingCell(v)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٬,](?=\d{3}(?!\d))/g, '');
  if (!s) return undefined;
  const m = s.match(/^(\d{1,7})(\.0+)?(\s*[^\d.,٫]*)$/);
  return m ? Number(m[1]) : null;
}

// Day first, as on Egyptian boxes. "05/2028" is the last day of that month.
export const readExpiry = (v: string | undefined | null) => readPrintedDate(openingCell(v))?.date ?? null;

export const openingStockSchema = z.object({
  fileName: z.string().trim().max(200).optional().default(''),
  skipBadRows: z.boolean(),
  rows: z
    .array(z.object({ row: z.number().int().min(1).max(1_000_000), values: z.record(z.string().max(60), z.string().max(2000)) }))
    .min(1, 'no_rows')
    .max(IMPORT_MAX_ROWS, 'too_many_rows'),
});

export interface OpeningLine {
  row: number;
  productId: string;
  name: { nameAr: string; nameEn: string };
  packSize: string | null;
  quantity: number;
  batchNumber: string | null;
  expiryDate: string | null;
}

export interface OpeningReport {
  saved: boolean;
  counts: { products: number; units: number; problems: number };
  // What is (or would be) added
  lines: OpeningLine[];
  // Products whose stock already started: nothing is added to them
  already: Array<{ row: number; name: { nameAr: string; nameEn: string } }>;
  problems: ImportProblem[];
  notices: ImportProblem[];
}

// The products that can still get opening stock, for the sheet to fill
export interface OpeningProducts {
  items: Array<{ nameAr: string; nameEn: string; barcode: string | null; packSize: string | null; trackBatches: boolean }>;
  already: number;
}
