import { z } from 'zod';
import { MATCH_MAX_ROWS, matchRowSchema, type AiUnavailable, type MatchedProduct, type MatchVia } from './matching';
import { normalizeHeader } from './product-import';
import { normalizeSearch } from './search';

// Order from a shortage list (docs/workflows/11-ai-assistance.md, part 1).
// Pasted text and sheet columns are read with plain code, so both work without the LLM.

export const SHORTAGE_MAX_ROWS = MATCH_MAX_ROWS;
export const SHORTAGE_MAX_QUANTITY = 100_000;

// ---- Requests and answers

export const shortageRowSchema = matchRowSchema.extend({
  // null: not written, or not clear. The person fills it in.
  quantity: z.number().int().min(1).max(SHORTAGE_MAX_QUANTITY).nullable().default(null),
});
export type ShortageRow = z.infer<typeof shortageRowSchema>;

// Used by employees only. A customer always uses their own account.
const customerId = z.string().uuid().optional();

export const shortageMatchSchema = z.object({
  customerId,
  rows: z.array(shortageRowSchema).min(1, 'no_rows').max(SHORTAGE_MAX_ROWS, 'too_many_rows'),
});
export const shortageConfirmSchema = z.object({
  customerId,
  names: z.array(z.object({ text: z.string().trim().min(1).max(300), productId: z.string().uuid() })).min(1).max(SHORTAGE_MAX_ROWS),
});

export type ShortageProduct = Omit<MatchedProduct, 'trackBatches'>;
export interface ShortageMatch {
  text: string;
  barcode: string | null;
  quantity: number | null;
  status: 'found' | 'choose' | 'not_found';
  via: MatchVia | null;
  product: ShortageProduct | null;
  // The most likely products first
  candidates: ShortageProduct[];
}
export interface ShortageAnswer {
  rows: ShortageMatch[];
  // Why the LLM did not help with the open rows, or null
  unavailable: AiUnavailable | null;
  // The photo had more than the largest number of rows
  truncated: boolean;
}
export interface AiStatus {
  available: boolean;
  reason: AiUnavailable | null;
}
export interface AiUsageReport {
  enabled: boolean;
  // false: the server has no key, so nothing can be sent
  configured: boolean;
  monthStart: string;
  limitUsd: string;
  usedUsd: string;
  features: Array<{ feature: 'shortage_list' | 'supplier_invoice'; requests: number; costUsd: string }>;
}

// ---- Reading a quantity out of written text

// Arabic and Persian digits to 0-9. One character stays one character, so positions still fit the original text.
const latinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const list = (...words: string[]) => words.sort((a, b) => b.length - a.length).join('|');
const AFTER_WORD = '(?![\\p{L}\\p{N}])';
const BEFORE_WORD = '(?<![\\p{L}\\p{N}])';

// The unit that products are sold in. A number with one of these is the quantity.
const UNIT = list(
  'علبة', 'علبه', 'علب', 'عبوة', 'عبوه', 'عبوات', 'قطعة', 'قطعه', 'قطع', 'زجاجة', 'زجاجه', 'زجاجات',
  'boxes', 'box', 'bx', 'packs', 'pack', 'pieces', 'piece', 'pcs', 'pc', 'bottles', 'bottle',
);
// "علبتين" is two boxes without any number
const TWO = list('علبتين', 'علبتان', 'عبوتين', 'قطعتين', 'زجاجتين');
// A strength, a volume, or how many are inside the pack. Never the quantity.
const MEASURE = list(
  'mg', 'mcg', 'µg', 'μg', 'ug', 'g', 'gm', 'gr', 'kg', 'ml', 'l', 'cm', 'mm', 'iu', 'i.u', 'spf', 'meq', 'mmol',
  'مجم', 'مج', 'ملجم', 'ملغ', 'ملغم', 'مللجم', 'ملليجرام', 'مليجرام', 'مللي', 'ملي', 'مل', 'ملل', 'مكجم', 'ميكروجرام', 'ميكرو', 'جم', 'جرام', 'جرامات', 'غ', 'غم', 'غرام', 'كجم', 'لتر', 'سم', 'سم٣', 'سم3', 'مم', 'وحدة', 'وحده', 'وحدة دولية',
  'tablets', 'tablet', 'tabs', 'tab', 'capsules', 'capsule', 'caps', 'cap', 'sachets', 'sachet', 'ampoules', 'ampoule', 'amps', 'amp', 'vials', 'vial', 'pads', 'wipes', 'doses', 'dose', 's',
  'قرص', 'اقراص', 'أقراص', 'كبسولة', 'كبسوله', 'كبسولات', 'كبسول', 'حبة', 'حبه', 'حبوب', 'امبول', 'أمبول', 'امبولات', 'أمبولات', 'فيال', 'كيس', 'اكياس', 'أكياس', 'جرعة', 'جرعه', 'منديل', 'مناديل', 'فوطة', 'فوط',
);
// Bigger or smaller than one selling unit, so the number is not our quantity. The person decides.
const OTHER_UNIT = list('كرتونة', 'كرتونه', 'كراتين', 'كرتون', 'كرتونتين', 'دستة', 'دسته', 'دست', 'شريط', 'شرائط', 'شرايط', 'شريطين', 'cartons', 'carton', 'ctn', 'dozens', 'dozen', 'strips', 'strip');
const COUNT_WORD = list('العدد', 'عدد', 'الكمية', 'الكميه', 'كمية', 'كميه', 'المطلوب', 'مطلوب', 'quantity', 'qty');

// Numbers people often see in a medicine name. Alone at the end of a name, they are not clear.
const LIKELY_STRENGTH = new Set([25, 40, 50, 75, 80]);
const looksLikeStrength = (n: number) => n >= 100 || LIKELY_STRENGTH.has(n);

interface Taken {
  quantity: number | null;
  // Parts of the text that are the quantity and not the name
  cut: Array<[number, number]>;
  // The quantity has a unit or a mark such as x, so there is no doubt
  marked: boolean;
  unsure?: boolean;
}
const NOTHING: Taken = { quantity: null, cut: [], marked: false };

const whole = (digits: string): number | null => {
  const n = Number(digits);
  return Number.isInteger(n) && n >= 1 && n <= SHORTAGE_MAX_QUANTITY ? n : null;
};

const NUMBER = '(?<![\\p{L}\\p{N}.,٫/*])(\\d{1,6})(?![\\d%٪/*]|[.,٫]\\d)';
const MARKED: RegExp[] = [
  // "عدد 10", "qty: 10"
  new RegExp(`${BEFORE_WORD}(?:${COUNT_WORD})\\s*[:=-]?\\s*(\\d{1,6})(?:\\s*(?:${UNIT}))?(?![\\d.,٫/%٪]|\\s*(?:${MEASURE}|${OTHER_UNIT})${AFTER_WORD}|\\p{L})`, 'iu'),
  // "10 علب", "10 boxes"
  new RegExp(`(?:[x×]\\s*)?${NUMBER}\\s*(?:${UNIT})${AFTER_WORD}`, 'iu'),
  // "10 x Panadol", "Panadol 10x"
  new RegExp(`${NUMBER}\\s*[x×](?!\\s*\\d)${AFTER_WORD}`, 'iu'),
  // "Panadol x10", "Panadol × 10"
  new RegExp(`(?<![\\p{L}\\p{N}])(?<!\\d\\s*)[x×]\\s*(\\d{1,6})(?![\\p{L}\\d%٪/.,٫]|\\s*(?:${MEASURE}|${OTHER_UNIT})${AFTER_WORD})`, 'iu'),
  // "Panadol: 10", "Panadol = 10", "Panadol (10)" at the end
  /[:=]\s*(\d{1,6})\s*$/u,
  /\(\s*(\d{1,6})\s*\)\s*$/u,
];

const HIDE_MEASURE = new RegExp(`\\d+(?:[.,٫/*+-]\\d+)*\\s*(?:%|٪|(?:${MEASURE})${AFTER_WORD}(?:\\s*/\\s*\\d*\\s*(?:${MEASURE})${AFTER_WORD})?)`, 'giu');
const HIDE_OTHER_UNIT = new RegExp(`\\d+\\s*(?:${OTHER_UNIT})${AFTER_WORD}`, 'giu');
const TWO_UNITS = new RegExp(`${BEFORE_WORD}(?:${TWO})${AFTER_WORD}`, 'iu');

function takeQuantity(s: string): Taken {
  // Strengths, sizes, and pack counts are hidden, so they are never seen as a quantity
  const hidden = s.replace(HIDE_MEASURE, (m) => '\u0001'.repeat(m.length)).replace(HIDE_OTHER_UNIT, (m) => '\u0002'.repeat(m.length));
  const hasStrength = hidden.includes('\u0001');
  // "5 شريط": the number has a meaning we cannot turn into selling units
  if (hidden.includes('\u0002')) return NOTHING;

  for (const re of MARKED) {
    const m = re.exec(hidden);
    if (!m) continue;
    return { quantity: whole(m[1]!), cut: [[m.index, m.index + m[0].length]], marked: true };
  }
  const two = TWO_UNITS.exec(hidden);
  if (two) return { quantity: 2, cut: [[two.index, two.index + two[0].length]], marked: true };

  // Bare numbers: before the name, or the last thing after it
  const first = /^\s*(\d{1,6})(?![\d.,٫/*%٪\p{L}])\s*-?\s*(?=\p{L})/u.exec(hidden);
  if (first) return { quantity: whole(first[1]!), cut: [[0, first[0].length]], marked: false };

  const last = /(?<![\p{L}\p{N}.,٫/*+])[-–]?\s*(?<![\d.,٫/*+])(\d{1,6})\s*$/u.exec(hidden);
  if (!last) return NOTHING;
  const n = whole(last[1]!);
  const before = hidden.slice(0, last.index);
  // Only one number, and it may be the strength ("بنادول 500") or part of the name ("Omega 3", "فيتامين ب 12")
  const otherNumber = hasStrength || /(?<![\p{L}\p{N}])\d/u.test(before);
  if (!otherNumber && n !== null && looksLikeStrength(n)) return NOTHING;
  if (!otherNumber && /(?:^|[^\p{L}])(?:\p{L}|omega|اوميجا|أوميجا|اوميغا|vitamin|vit|فيتامين)\s*[-–]?\s*$/iu.test(before)) return NOTHING;
  return { quantity: n, cut: [[last.index, last.index + last[0].length]], marked: false, unsure: !otherNumber };
}

const tidy = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/^[\s\-–—•*·:=.)\]]+|[\s\-–—•*·:=(\[]+$/g, '')
    .trim();

// Longer than any product name with its notes
const MAX_ITEM = 400;

export interface ShortageItem {
  // What the person wrote, to show it next to the product
  written: string;
  text: string;
  barcode: string | null;
  quantity: number | null;
  // The quantity is the only number and has no unit: "Concor 5" may be the 5 mg strength.
  // Once the product is known, isStrengthOf tells.
  unsure: boolean;
}

// One written item, for example "بنادول ١٠ علب". onlyMarked: a number without a unit or a mark is left in the name.
export function readShortageItem(written: string, onlyMarked = false): ShortageItem {
  const original = written.slice(0, MAX_ITEM).replace(/\s+/g, ' ').trim();
  const code = /(?<![\p{L}\p{N}.])\d{8,14}(?![\p{L}\p{N}.])/u.exec(latinDigits(original));
  const rest = code ? tidy(original.slice(0, code.index) + ' ' + original.slice(code.index + code[0].length)) : original;
  const found = takeQuantity(latinDigits(rest));
  const taken = onlyMarked && !found.marked ? NOTHING : found;
  let text = rest;
  for (const [from, to] of taken.cut) text = `${text.slice(0, from)} ${text.slice(to)}`;
  return { written: original, text: tidy(text).slice(0, 300), barcode: code ? code[0] : null, quantity: taken.quantity, unsure: taken.unsure ?? false };
}

// True when a product's strength has this number: 5 and "5 mg"
export function isStrengthOf(quantity: number | null, strength: string | null | undefined): boolean {
  if (quantity === null || !strength) return false;
  return (latinDigits(strength).match(/\d+(?:\.\d+)?/g) ?? []).some((n) => Number(n) === quantity);
}

// WhatsApp puts the time and the sender before a copied message. They are not part of the list,
// and the sender's name must not go anywhere.
const WHATSAPP = [/^\[[^\]\n]{6,40}\]\s*[^:\n]{1,60}:\s*/, /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}[,،]?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?|ص|م)?\s*[-–]\s*[^:\n]{1,60}:\s*/i];

// "1- بنادول", "2) كونجستال": numbers that count the lines, not the quantity
const LINE_NUMBER = /^\s*(\d{1,3})\s*([-–.):])\s*(?=[^\d\s])/;

// Pasted text: one item on each line, or separated by commas
export function parseShortageText(input: string): ShortageItem[] {
  const parts: Array<{ text: string; sameLine: boolean }> = [];
  for (const raw of input.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').split(/\r\n|\r|\n/)) {
    let line = raw.replace(/\u00a0/g, ' ').trim();
    const latin = latinDigits(line);
    for (const re of WHATSAPP) {
      const m = re.exec(latin);
      if (m) {
        line = line.slice(m[0].length);
        break;
      }
    }
    // A comma between two digits belongs to the number: "2,5 mg"
    line
      .split(/[،؛;]|,(?![0-9٠-٩])|(?<![0-9٠-٩]),/)
      .map((x) => x.replace(/^[\s•*·▪●✅✔-]+/u, '').trim())
      .filter((x) => /[\p{L}\p{N}]/u.test(x.slice(0, MAX_ITEM)))
      .forEach((text, i) => parts.push({ text, sameLine: i > 0 }));
  }

  const numbers = parts.map((p) => {
    const m = LINE_NUMBER.exec(latinDigits(p.text));
    return m ? { n: Number(m[1]), mark: m[2]!, length: m[0].length } : null;
  });
  // They count the lines when they go up by one
  const counting = (i: number) => {
    const n = numbers[i]!.n;
    return numbers.some((x, j) => x && ((j < i && x.n === n - 1) || (j > i && x.n === n + 1)));
  };

  const items: ShortageItem[] = [];
  parts.forEach((p, i) => {
    const number = numbers[i];
    let text = p.text;
    // "1) بنادول" is always a line number. "10 - بنادول" alone is a quantity.
    if (number && (counting(i) || /[.)]/.test(number.mark) || number.n === 1)) text = text.slice(number.length);
    const item = readShortageItem(text);
    // "Panadol, 10": the comma was between a name and its quantity
    const onlyNumber = /^\d{1,6}$/.test(latinDigits(p.text)) ? whole(latinDigits(p.text)) : !item.text && !item.barcode ? item.quantity : null;
    const previous = items.at(-1);
    if (p.sameLine && previous && previous.quantity === null && onlyNumber !== null) {
      previous.quantity = onlyNumber;
      previous.unsure = false;
      previous.written = `${previous.written}، ${p.text}`;
      return;
    }
    if (!item.text && !item.barcode) item.text = item.written.slice(0, 300);
    items.push(item);
  });
  return items;
}

// ---- Reading a sheet with any layout

export interface ShortageColumns {
  // The row with the column names, or null when the sheet starts with products
  headerRow: number | null;
  name: number | null;
  barcode: number | null;
  quantity: number | null;
}

type Field = 'name' | 'barcode' | 'quantity' | 'other';
const HEADERS: Array<[Field, string[]]> = [
  // Checked first, so "رصيد الكمية" and "سعر الصنف" are not taken by mistake
  ['other', ['سعر', 'السعر', 'price', 'cost', 'رصيد', 'الرصيد', 'balance', 'stock', 'on hand', 'اجمالي', 'الاجمالي', 'total', 'قيمة', 'القيمة', 'value', 'ملاحظات', 'notes', 'note', 'التاريخ', 'date', 'expiry', 'الصلاحية', 'الشركة', 'company', 'manufacturer', 'خصم', 'discount', 'رقم الصنف', 'كود الصنف', 'العميل', 'الصيدلية', 'customer', 'item code', 'item no']],
  ['barcode', ['barcode', 'bar code', 'ean', 'gtin', 'upc', 'الباركود', 'باركود']],
  ['quantity', ['quantity', 'qty', 'count', 'الكمية', 'كمية', 'العدد', 'عدد', 'النقص']],
  ['name', ['name', 'item', 'product', 'medicine', 'drug', 'description', 'الصنف', 'صنف', 'الأصناف', 'اصناف', 'الاسم', 'اسم', 'المنتج', 'منتج', 'الدواء', 'دواء', 'البيان', 'النواقص', 'نواقص']],
  // Checked last, so "اسم الصنف المطلوب" is a name and "المطلوب" alone is a quantity
  ['quantity', ['المطلوب', 'مطلوب', 'الطلب', 'طلب', 'needed', 'required', 'order']],
];
// Whole headers only: too short to look for inside other words
const EXACT_OTHER = ['م', '#', 'no', 'no.', 'sn', 's/n', 'serial', 'مسلسل', 'ت', 'code', 'كود', 'الكود'].map(normalizeHeader).concat('');
const KEYS = HEADERS.map(([field, words]) => [field, words.map(normalizeHeader)] as const);

function headerField(cell: string): Field | null {
  const h = normalizeHeader(cell);
  // A long cell, or one with a number, is a product and not a column name
  if (!h || h.length > 40 || /\d/.test(h)) return null;
  for (const [field, words] of KEYS) if (words.includes(h)) return field;
  if (EXACT_OTHER.includes(h)) return 'other';
  if (cell.trim().split(/\s+/).length > 4) return null;
  // "الكمية المطلوبة", "اسم الصنف": whole words inside the header
  const parts = normalizeSearch(cell).split(/[^\p{L}\p{N}]+/u).map(normalizeHeader);
  for (const [field, words] of KEYS) if (parts.some((p) => p && words.includes(p))) return field;
  return null;
}

const isBarcode = (v: string) => /^\d{8,14}$/.test(latinDigits(v).trim());
const isWhole = (v: string) => readSheetQuantity(v) !== null;

export function detectShortageColumns(table: string[][]): ShortageColumns {
  const out: ShortageColumns = { headerRow: null, name: null, barcode: null, quantity: null };
  const width = Math.max(0, ...table.map((r) => r.length));

  // The header is one of the first rows: a title or the pharmacy's name can stand above it
  let best = 0;
  table.slice(0, 15).forEach((row, i) => {
    const fields = new Set(row.map(headerField).filter((f) => f !== null));
    const filled = row.filter((c) => c.trim()).length;
    const useful = [...fields].filter((f) => f !== 'other').length;
    // One known name is enough only when the sheet has one column, or the other names are known too
    const score = useful >= 2 ? useful + 1 : useful === 1 && (filled === 1 ? width === 1 || nextIsWider(table, i) === false : fields.has('other')) ? 1 : 0;
    if (score > best) {
      best = score;
      out.headerRow = i;
    }
  });

  const fields: Array<Field | null> = Array.from({ length: width }, () => null);
  if (out.headerRow !== null) {
    const header = table[out.headerRow]!;
    for (let c = 0; c < width; c++) fields[c] = headerField(header[c] ?? '');
    for (const f of ['name', 'barcode', 'quantity'] as const) {
      const c = fields.indexOf(f);
      if (c >= 0) out[f] = c;
    }
  }

  // What the header did not say, the cells show
  const data = table.slice(out.headerRow === null ? 0 : out.headerRow + 1);
  const columns = Array.from({ length: width }, (_, c) => {
    const cells = data.map((r) => (r[c] ?? '').trim()).filter(Boolean);
    const share = (test: (v: string) => boolean) => (cells.length ? cells.filter(test).length / cells.length : 0);
    const numbers = cells.map((v) => readSheetQuantity(v));
    return {
      c,
      free: fields[c] === null,
      other: fields[c] === 'other',
      cells: cells.length,
      barcode: share(isBarcode),
      whole: share((v) => isWhole(v) && !isBarcode(v)),
      counting: cells.length > 1 && numbers.every((n, i) => n === (numbers[0] ?? 0) + i),
      letters: cells.reduce((s, v) => s + (v.match(/\p{L}/gu)?.length ?? 0), 0) / Math.max(1, cells.length),
    };
  });
  const taken = () => [out.name, out.barcode, out.quantity];
  if (out.barcode === null) {
    // A column called "code" may hold barcodes too
    out.barcode = columns.find((x) => !taken().includes(x.c) && x.barcode >= 0.6)?.c ?? null;
  }
  if (out.name === null) {
    const words = columns.filter((x) => !taken().includes(x.c) && !x.other && x.letters >= 2).sort((a, b) => b.letters - a.letters);
    out.name = words[0]?.c ?? null;
  }
  if (out.quantity === null) {
    const numbers = columns.filter((x) => !taken().includes(x.c) && x.free && x.whole >= 0.6 && !x.counting);
    // Usually written after the name
    out.quantity = (numbers.find((x) => out.name !== null && x.c > out.name) ?? numbers[0])?.c ?? null;
  }
  return out;
}

// A single cell above rows with more cells is a title, not a header
function nextIsWider(table: string[][], i: number): boolean {
  return table.slice(i + 1, i + 6).some((r) => r.filter((c) => c.trim()).length > 1);
}

// "12", "١٢", "12.0", "12 علبة" -> 12. Anything else is not clear.
export function readSheetQuantity(v: string | undefined): number | null {
  const m = new RegExp(`^(\\d{1,6})(?:\\.0+)?\\s*(?:${UNIT})?$`, 'iu').exec(latinDigits((v ?? '').trim()));
  return m ? whole(m[1]!) : null;
}

// The rows of a sheet, once the columns are known. Empty rows are left out.
export function readShortageRows(table: string[][], columns: ShortageColumns): ShortageItem[] {
  const cell = (r: string[], c: number | null) => (c === null ? '' : (r[c] ?? '').replace(/\s+/g, ' ').trim());
  const items: ShortageItem[] = [];
  for (const r of table.slice(columns.headerRow === null ? 0 : columns.headerRow + 1)) {
    const name = cell(r, columns.name);
    const code = latinDigits(cell(r, columns.barcode)).replace(/^'/, '');
    if (!name && !code) continue;
    const barcode = code ? code.slice(0, 64) : null;
    if (columns.quantity !== null) {
      items.push({ written: name || code, text: name.slice(0, 300), barcode, quantity: readSheetQuantity(cell(r, columns.quantity)), unsure: false });
    } else {
      // No quantity column: it may be written in the name, "بنادول 10 علب". A bare number stays in the name.
      const item = readShortageItem(name, true);
      items.push({ ...item, written: name || code, barcode: barcode ?? item.barcode });
    }
  }
  return items;
}
