import { z } from 'zod';
import { normalizeSearch } from './search';
import { normalizeHeader, readWholeNumber, type Bilingual } from './product-import';
import type { AiBlockReason } from './ai';

// Order from a shortage list, step 1 without the LLM (docs/sub-plans/11-order-from-shortage-list.md).
// The browser reads the sheet (C-96) and sends only the text of the rows.

export const SHORTAGE_MAX_ROWS = 200; // the same limit as the cart (C-93)
export const SHORTAGE_MAX_FILE_BYTES = 2 * 1024 * 1024;

export type ShortageFieldKey = 'barcode' | 'name' | 'quantity';

export const SHORTAGE_FIELDS: ReadonlyArray<{ key: ShortageFieldKey; label: Bilingual; aliases: string[] }> = [
  { key: 'barcode', label: { en: 'Barcode', ar: 'الباركود' }, aliases: ['bar code', 'ean', 'gtin', 'item code', 'code', 'باركود', 'كود', 'الكود'] },
  {
    key: 'name',
    label: { en: 'Product name', ar: 'اسم الصنف' },
    aliases: ['name', 'product', 'item', 'item name', 'product name', 'description', 'الاسم', 'الصنف', 'صنف', 'اسم المنتج', 'المنتج', 'البيان', 'اسم الدواء', 'الدواء', 'النواقص'],
  },
  { key: 'quantity', label: { en: 'Quantity', ar: 'الكمية' }, aliases: ['qty', 'quantity', 'count', 'amount', 'units', 'كمية', 'الكميه', 'العدد', 'عدد', 'المطلوب'] },
];

// Finds which column holds the barcode, the name, and the quantity. Each is used by the first column that matches.
export function matchShortageHeaders(headers: string[]): Array<ShortageFieldKey | null> {
  const used = new Set<ShortageFieldKey>();
  return headers.map((h) => {
    const parts = [h, ...h.split(/[/|]/)].map(normalizeHeader).filter(Boolean);
    const f = SHORTAGE_FIELDS.find((x) => !used.has(x.key) && parts.some((p) => [x.key, x.label.en, x.label.ar, `${x.label.en} / ${x.label.ar}`, ...x.aliases].map(normalizeHeader).includes(p)));
    if (!f) return null;
    used.add(f.key);
    return f.key;
  });
}

// "10", "١٠ علب", "10 boxes" -> 10. Anything else -> null (the person types it)
export function readQuantity(v: string | undefined | null): number | null {
  const n = readWholeNumber(v);
  return typeof n === 'number' && n >= 1 && n <= 100_000 ? n : null;
}

// The text a remembered name is stored and compared with (C-97)
export const shortageNameKey = (name: string) => normalizeSearch(name).replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

// A barcode from a sheet: digits only, Arabic digits made Latin
export const shortageBarcode = (v: string) => normalizeSearch(v).replace(/[^0-9a-z]/g, '');

// ---- Requests and answers

const rowSchema = z
  .object({
    row: z.number().int().min(1).max(100_000),
    name: z.string().trim().max(200).optional().default(''),
    barcode: z.string().trim().max(50).optional().default(''),
    quantity: z.number().int().min(1).max(100_000).nullable().optional().default(null),
  })
  .refine((r) => r.name !== '' || r.barcode !== '', 'name_or_barcode_required');

export const shortageMatchSchema = z.object({
  customerId: z.string().uuid().optional(),
  rows: z.array(rowSchema).min(1).max(SHORTAGE_MAX_ROWS),
});
export type ShortageMatchRequest = z.input<typeof shortageMatchSchema>;

export const shortageConfirmSchema = z.object({
  customerId: z.string().uuid().optional(),
  choices: z
    .array(z.object({ name: z.string().trim().min(1).max(200), productId: z.string().uuid() }))
    .min(1)
    .max(SHORTAGE_MAX_ROWS),
});

export type ShortageRowStatus = 'found' | 'choose' | 'not_found' | 'out_of_stock';
// 'ai': step 2, the LLM chose among the catalog candidates and the code checked it
export type ShortageMatchedBy = 'barcode' | 'remembered' | 'name' | 'search' | 'ai';

// What a customer may see of a product: no quantities (C-56), no cost
export interface ShortageProduct {
  id: string;
  nameAr: string;
  nameEn: string;
  packSize: string;
  barcode: string | null;
  inStock: boolean;
}

export interface ShortageRowResult {
  row: number;
  name: string;
  barcode: string;
  quantity: number | null;
  status: ShortageRowStatus;
  matchedBy: ShortageMatchedBy | null;
  product: ShortageProduct | null;
  // For "choose one": up to 3 likely products
  candidates: ShortageProduct[];
}

export interface ShortageMatchResult {
  rows: ShortageRowResult[];
  counts: Record<ShortageRowStatus, number>;
  // Step 2: whether the LLM helped with the rows search could not settle, and if it could not, why.
  // reason is null when AI was used or no row needed it.
  ai?: { used: boolean; reason: AiBlockReason | null };
}
