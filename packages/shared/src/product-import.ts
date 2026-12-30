import { z } from 'zod';
import { normalizeSearch } from './search';

// Product import and export (docs/workflows/12-product-import-and-export.md).
// The browser reads the sheet and matches columns. The backend reads each cell with the readers below.

export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface Bilingual {
  en: string;
  ar: string;
}

export type ImportFieldKey =
  | 'productType'
  | 'nameAr'
  | 'nameEn'
  | 'barcode'
  | 'brand'
  | 'category'
  | 'unit'
  | 'packSize'
  | 'costPrice'
  | 'sellingPrice'
  | 'description'
  | 'trackBatches'
  | 'activeIngredient'
  | 'strength'
  | 'dosageForm'
  | 'storage'
  | 'publicPrice'
  | 'registrationNumber'
  | 'needsPrescription'
  | 'shadeName'
  | 'shadeNumber'
  | 'suitableFor'
  | 'periodAfterOpening';

export interface ImportField {
  key: ImportFieldKey;
  label: Bilingual;
  // 'always': every row. 'new': new products only. 'medicine': new medicines only. 'no': never.
  required: 'always' | 'new' | 'medicine' | 'no';
  // Other header names this field recognizes, in Arabic and English
  aliases: string[];
}

// Column order of the template and of the export
export const IMPORT_FIELDS: readonly ImportField[] = [
  { key: 'productType', label: { en: 'Product type', ar: 'نوع المنتج' }, required: 'always', aliases: ['type', 'kind', 'النوع', 'نوع', 'نوع الصنف'] },
  { key: 'nameAr', label: { en: 'Name in Arabic', ar: 'الاسم بالعربي' }, required: 'always', aliases: ['name (arabic)', 'arabic name', 'name ar', 'name_ar', 'الاسم بالعربية', 'الاسم العربي', 'اسم المنتج بالعربي', 'اسم الصنف', 'اسم الصنف بالعربي', 'الاسم', 'اسم المنتج'] },
  { key: 'nameEn', label: { en: 'Name in English', ar: 'الاسم بالإنجليزي' }, required: 'always', aliases: ['name (english)', 'english name', 'name en', 'name_en', 'name', 'product name', 'item name', 'الاسم بالانجليزية', 'الاسم الانجليزي', 'اسم الصنف بالانجليزي', 'اسم المنتج بالانجليزي'] },
  { key: 'barcode', label: { en: 'Barcode', ar: 'الباركود' }, required: 'no', aliases: ['bar code', 'ean', 'upc', 'gtin', 'item code', 'باركود', 'كود', 'الكود'] },
  { key: 'brand', label: { en: 'Brand', ar: 'العلامة التجارية' }, required: 'always', aliases: ['manufacturer', 'company', 'maker', 'brand name', 'الماركة', 'الشركة', 'الشركة المصنعة', 'المصنع', 'الشركه'] },
  { key: 'category', label: { en: 'Category', ar: 'الفئة' }, required: 'always', aliases: ['group', 'section', 'التصنيف', 'القسم', 'المجموعة'] },
  { key: 'unit', label: { en: 'Selling unit', ar: 'وحدة البيع' }, required: 'always', aliases: ['unit', 'uom', 'الوحدة', 'وحده', 'وحدة'] },
  { key: 'packSize', label: { en: 'Pack size', ar: 'حجم العبوة' }, required: 'always', aliases: ['pack', 'package size', 'size', 'pack/size', 'العبوة', 'الحجم', 'عبوة'] },
  { key: 'costPrice', label: { en: 'Cost price', ar: 'سعر التكلفة' }, required: 'new', aliases: ['cost', 'purchase price', 'buy price', 'التكلفة', 'سعر الشراء'] },
  { key: 'sellingPrice', label: { en: 'Selling price', ar: 'سعر البيع' }, required: 'new', aliases: ['price', 'sale price', 'wholesale price', 'السعر', 'سعر الجملة'] },
  { key: 'description', label: { en: 'Description', ar: 'الوصف' }, required: 'no', aliases: ['details', 'notes', 'التفاصيل', 'ملاحظات'] },
  { key: 'trackBatches', label: { en: 'Batch tracking', ar: 'تتبع التشغيلات' }, required: 'no', aliases: ['track batches', 'batches', 'تتبع التشغيلة', 'التشغيلات'] },
  { key: 'activeIngredient', label: { en: 'Active ingredient', ar: 'المادة الفعالة' }, required: 'medicine', aliases: ['ingredient', 'scientific name', 'generic name', 'الاسم العلمي'] },
  { key: 'strength', label: { en: 'Strength', ar: 'التركيز' }, required: 'medicine', aliases: ['dose', 'concentration', 'القوة', 'الجرعة'] },
  { key: 'dosageForm', label: { en: 'Dosage form', ar: 'الشكل الدوائي' }, required: 'medicine', aliases: ['form', 'الشكل'] },
  { key: 'storage', label: { en: 'Storage', ar: 'الحفظ' }, required: 'medicine', aliases: ['storage condition', 'التخزين', 'طريقة الحفظ'] },
  { key: 'publicPrice', label: { en: 'Public price', ar: 'سعر الجمهور' }, required: 'no', aliases: ['consumer price', 'retail price', 'pharmacy price', 'سعر المستهلك'] },
  { key: 'registrationNumber', label: { en: 'Registration number', ar: 'رقم التسجيل' }, required: 'no', aliases: ['reg no', 'registration no', 'رقم التسجيل بالهيئة'] },
  { key: 'needsPrescription', label: { en: 'Needs prescription', ar: 'يحتاج روشتة' }, required: 'no', aliases: ['prescription', 'rx', 'روشتة', 'وصفة طبية'] },
  { key: 'shadeName', label: { en: 'Shade name', ar: 'اسم اللون' }, required: 'no', aliases: ['shade', 'color', 'colour', 'اللون', 'الدرجة'] },
  { key: 'shadeNumber', label: { en: 'Shade number', ar: 'رقم اللون' }, required: 'no', aliases: ['color number', 'colour number', 'رقم الدرجة'] },
  { key: 'suitableFor', label: { en: 'Suitable for', ar: 'مناسب لـ' }, required: 'no', aliases: ['skin type', 'hair type', 'نوع البشرة', 'نوع الشعر'] },
  { key: 'periodAfterOpening', label: { en: 'Months after opening', ar: 'شهور بعد الفتح' }, required: 'no', aliases: ['period after opening', 'pao', 'الصلاحية بعد الفتح', 'مدة الاستخدام بعد الفتح'] },
];

export const IMPORT_FIELD_KEYS = IMPORT_FIELDS.map((f) => f.key);

// A column for an extra field the owner added (C-71) is keyed "extra:<field id>"
export const extraKey = (fieldId: string) => `extra:${fieldId}`;
export const isExtraKey = (key: string) => key.startsWith('extra:');
export const extraIdOf = (key: string) => key.slice('extra:'.length);

// The header written in the template and the export, for example "Brand / العلامة التجارية"
export const sheetHeader = (label: Bilingual) => `${label.en} / ${label.ar}`;

// Compares headers without case, spaces, punctuation, or Arabic spelling differences
export function normalizeHeader(text: string): string {
  return normalizeSearch(text).replace(/[^\p{L}\p{N}]/gu, '');
}

// Finds the field a sheet header means, or null. Extra fields are matched by their name.
export function matchHeader(header: string, extraFields: Array<{ id: string; nameEn: string; nameAr: string }> = []): string | null {
  const parts = [header, ...header.split(/[/|]/)].map(normalizeHeader).filter(Boolean);
  if (!parts.length) return null;
  for (const f of IMPORT_FIELDS) {
    const names = [f.key, f.label.en, f.label.ar, sheetHeader(f.label), ...f.aliases].map(normalizeHeader);
    if (parts[0] && names.includes(parts[0])) return f.key;
  }
  for (const e of extraFields) {
    const names = [e.nameEn, e.nameAr, `${e.nameEn} / ${e.nameAr}`].map(normalizeHeader);
    if (parts[0] && names.includes(parts[0])) return extraKey(e.id);
  }
  // "Brand / العلامة التجارية" written differently: try each half
  for (const p of parts.slice(1)) {
    for (const f of IMPORT_FIELDS) {
      if ([f.key, f.label.en, f.label.ar, ...f.aliases].map(normalizeHeader).includes(p)) return f.key;
    }
    for (const e of extraFields) {
      if ([e.nameEn, e.nameAr].map(normalizeHeader).includes(p)) return extraKey(e.id);
    }
  }
  return null;
}

// Matches every header at once. A field is used by one column only: the first that matches.
export function matchHeaders(headers: string[], extraFields: Array<{ id: string; nameEn: string; nameAr: string }> = []): Array<string | null> {
  const used = new Set<string>();
  return headers.map((h) => {
    const key = matchHeader(h, extraFields);
    if (!key || used.has(key)) return null;
    used.add(key);
    return key;
  });
}

// ---- Cell readers. Each returns undefined for an empty cell and null for a value it cannot read.

const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

export const cellText = (v: string | undefined | null) => (v ?? '').replace(/\s+/g, ' ').trim();

// "1,250.50", "١٢٥٠٫٥", "52.5 EGP", "52.5 ج.م" -> "1250.50", "1250.50", "52.50", "52.50"
export function readMoney(v: string | undefined | null): string | null | undefined {
  let s = cellText(v);
  if (!s) return undefined;
  s = toLatinDigits(s)
    .replace(/٫/g, '.')
    .replace(/[٬,\s]/g, '')
    .replace(/(egp|le|l\.e\.?|ج\.?م\.?|جنيه|جنية)$/i, '')
    .replace(/^(egp|le)/i, '');
  if (!/^\d{1,10}(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) return null;
  return `${whole}.${(frac + '00').slice(0, 2)}`;
}

const YES = ['yes', 'y', 'true', '1', 'نعم', 'ايوه', 'اه', 'صح', 'x', '✓', '✔'];
const NO = ['no', 'n', 'false', '0', 'لا', 'لأ'];
export function readYesNo(v: string | undefined | null): boolean | null | undefined {
  const s = normalizeSearch(cellText(v));
  if (!s) return undefined;
  if (YES.map(normalizeSearch).includes(s)) return true;
  if (NO.map(normalizeSearch).includes(s)) return false;
  return null;
}

const MEDICINE = ['medicine', 'medicines', 'medical', 'drug', 'drugs', 'pharma', 'دواء', 'ادوية', 'ادويه', 'دوا', 'علاج'];
const COSMETIC = ['cosmetic', 'cosmetics', 'beauty', 'تجميل', 'مستحضرات تجميل', 'مستحضر تجميل', 'كوزمتك', 'كوزماتكس'];
export function readProductType(v: string | undefined | null): 'medicine' | 'cosmetic' | null | undefined {
  const s = normalizeSearch(cellText(v));
  if (!s) return undefined;
  if (MEDICINE.map(normalizeSearch).includes(s)) return 'medicine';
  if (COSMETIC.map(normalizeSearch).includes(s)) return 'cosmetic';
  return null;
}

const ROOM = ['room', 'normal', 'room temperature', 'ambient', 'عادي', 'عادى', 'درجة حرارة الغرفة', 'حرارة الغرفة'];
const FRIDGE = ['fridge', 'refrigerator', 'cold', 'keep cold', '2-8', 'ثلاجة', 'تلاجة', 'تبريد', 'مبرد', 'بارد'];
export function readStorage(v: string | undefined | null): 'room' | 'fridge' | null | undefined {
  const s = normalizeSearch(cellText(v));
  if (!s) return undefined;
  if (ROOM.map(normalizeSearch).includes(s)) return 'room';
  if (FRIDGE.map(normalizeSearch).includes(s)) return 'fridge';
  return null;
}

// "12", "12 months", "١٢ شهر" -> 12
export function readWholeNumber(v: string | undefined | null): number | null | undefined {
  const s = toLatinDigits(cellText(v));
  if (!s) return undefined;
  const m = s.match(/^(\d{1,6})(\s*\D*)$/);
  return m ? Number(m[1]) : null;
}

// "2026-12-31", "31/12/2026", "31-12-2026" -> "2026-12-31"
export function readDate(v: string | undefined | null): string | null | undefined {
  const s = toLatinDigits(cellText(v));
  if (!s) return undefined;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else {
    match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!match) return null;
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

export function readNumber(v: string | undefined | null): string | null | undefined {
  const s = toLatinDigits(cellText(v)).replace(/٫/g, '.').replace(/[٬,]/g, '');
  if (!s) return undefined;
  return /^-?\d+(\.\d+)?$/.test(s) ? s : null;
}

// Excel cells that hold numbers come with float noise, for example 52.49999999999 -> "52.5"
// Whole numbers stay exact, so a 13-digit barcode keeps every digit.
export function numberCellText(n: number): string {
  if (Number.isInteger(n)) return Number.isSafeInteger(n) ? String(n) : n.toLocaleString('en-US', { useGrouping: false });
  return String(Number(n.toPrecision(12)));
}

// Text that a spreadsheet would run as a formula gets a ' in front
export function safeSheetText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

// ---- Request and answer

export const IMPORT_MODES = ['add', 'update'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export const importRequestSchema = z.object({
  fileName: z.string().trim().max(200).optional().default(''),
  mode: z.enum(IMPORT_MODES),
  createMissingLists: z.boolean(),
  skipBadRows: z.boolean(),
  rows: z
    .array(
      z.object({
        // The row number in the sheet, shown in problems
        row: z.number().int().min(1).max(1_000_000),
        // Cell text by field key, or by extraKey(fieldId)
        values: z.record(z.string().max(60), z.string().max(2000)),
      }),
    )
    .min(1, 'no_rows')
    .max(IMPORT_MAX_ROWS, 'too_many_rows'),
});
export type ImportRequest = z.input<typeof importRequestSchema>;

export type ImportRowStatus = 'added' | 'updated' | 'exists' | 'problem';

export interface ImportProblem {
  row: number;
  // A field key, extraKey(id), or null for the whole row
  field: string | null;
  message: Bilingual;
}

export interface ImportReport {
  saved: boolean;
  counts: { added: number; updated: number; exists: number; problems: number };
  rows: Array<{ row: number; status: ImportRowStatus; productId?: string }>;
  problems: ImportProblem[];
  // Things to know that are not problems, for example ignored prices
  notices: ImportProblem[];
  // Brands, categories, and dosage forms that were (or would be) created
  newLists: { brands: string[]; categories: string[]; dosageForms: string[] };
}

// The export answer: one row per product, cell text by field key, in IMPORT_FIELDS order then extra fields
export interface ProductExport {
  extraFields: Array<{ id: string; nameEn: string; nameAr: string }>;
  rows: Array<Record<string, string>>;
}
