import { NOT_NEEDED, OPENING_FIELDS, IMPORT_FIELDS, IMPORT_MAX_FILE_BYTES, IMPORT_MAX_ROWS, numberCellText, safeSheetText, sheetHeader, type OpeningProducts, type ProductExport } from '@cosmo/shared';

// Reads and writes product sheets in the browser (docs/workflows/12-product-import-and-export.md).
// The spreadsheet libraries load only when one of these functions runs.

export interface SheetRows {
  headers: string[];
  rows: Array<{ row: number; cells: string[] }>;
}

export type SheetErrorCode = 'too_big' | 'too_many_rows' | 'unreadable' | 'empty';
export class SheetError extends Error {
  constructor(
    public code: SheetErrorCode,
    public limit?: number,
  ) {
    super(code);
  }
}

type Raw = unknown[][];

export interface OpenedSheet {
  sheets: string[];
  read: (sheet: string) => SheetRows;
  // Every cell as text, for sheets where the first row may not be the column names
  table: (sheet: string) => string[][];
}

function cellToText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return numberCellText(v);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).trim();
}

function toRows(raw: Raw): SheetRows {
  if (!raw.length) throw new SheetError('empty');
  const width = Math.max(...raw.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => cellToText(raw[0]?.[i]));
  // Trailing empty header columns are dropped
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  const rows: SheetRows['rows'] = [];
  raw.slice(1).forEach((r, i) => {
    const cells = headers.map((_, c) => cellToText(r[c]));
    if (cells.some((c) => c !== '')) rows.push({ row: i + 2, cells });
  });
  if (!headers.length || !rows.length) throw new SheetError('empty');
  if (rows.length > IMPORT_MAX_ROWS) throw new SheetError('too_many_rows', IMPORT_MAX_ROWS);
  return { headers, rows };
}

// Excel in Arabic often saves .csv in the old Windows letters instead of UTF-8
async function csvText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1256').decode(bytes);
  }
}

const toTable = (raw: Raw) => raw.map((r) => r.map(cellToText));

// Opens an .xlsx or .csv file. For .csv there is one sheet.
export async function readSheet(file: File): Promise<OpenedSheet> {
  if (file.size > IMPORT_MAX_FILE_BYTES) throw new SheetError('too_big', IMPORT_MAX_FILE_BYTES);
  const isCsv = /\.(csv|txt)$/i.test(file.name) || file.type === 'text/csv';
  try {
    if (isCsv) {
      const Papa = (await import('papaparse')).default;
      let text = await csvText(file);
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      const result = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' });
      const raw = result.data as Raw;
      return { sheets: [file.name], read: () => toRows(raw), table: () => toTable(raw) };
    }
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const all = await readXlsxFile(file);
    if (!all.length) throw new SheetError('empty');
    const rawOf = (name: string) => (all.find((s) => s.sheet === name) ?? all[0]!).data as Raw;
    return {
      sheets: all.map((s) => s.sheet),
      read: (name) => toRows(rawOf(name)),
      table: (name) => toTable(rawOf(name)),
    };
  } catch (e) {
    if (e instanceof SheetError) throw e;
    throw new SheetError('unreadable');
  }
}

const headerRow = () => IMPORT_FIELDS.map((f) => sheetHeader(f.label));

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// asText: columns where Excel must keep what is typed. It turns "05/27" into a day of this year.
export async function saveXlsx(table: string[][], fileName: string, rtl: boolean, asText: number[] = []) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const header = table[0] ?? [];
  const data = table.map((r, i) => r.map((v, c) => (i === 0 ? { value: v, fontWeight: 'bold' as const } : asText.includes(c) ? { value: v, type: String, format: '@' } : v)));
  const blob = await writeXlsxFile(data as never, {
    columns: header.map((h) => ({ width: Math.min(40, Math.max(14, h.length + 2)) })),
    rightToLeft: rtl,
  }).toBlob();
  saveBlob(blob, fileName);
}

// The last one has only what is required
const EXAMPLES: Array<Record<string, string>> = [
  {
    productType: 'medicine',
    nameAr: 'بنادول اكسترا ٥٠٠ مجم',
    nameEn: 'Panadol Extra 500 mg',
    barcode: '6221000123456',
    brand: 'GSK',
    category: 'Painkillers',
    unit: 'Box',
    packSize: '24 tablets',
    costPrice: '41.00',
    sellingPrice: '52.50',
    description: 'Paracetamol and caffeine tablets',
    trackBatches: 'yes',
    activeIngredient: 'Paracetamol + Caffeine',
    strength: '500 mg + 65 mg',
    dosageForm: 'Tablet',
    storage: 'room',
    publicPrice: '58.00',
    registrationNumber: '12345/2020',
    needsPrescription: 'no',
  },
  {
    productType: 'cosmetic',
    nameAr: 'كريم ترطيب نيفيا ٢٠٠ مل',
    nameEn: 'Nivea Soft Moisturizing Cream 200 ml',
    barcode: '4005808123456',
    brand: 'Nivea',
    category: 'Skin care',
    unit: 'Piece',
    packSize: '200 ml',
    costPrice: '78.00',
    sellingPrice: '95.00',
    description: 'Light cream for face, hands and body',
    trackBatches: 'no',
    suitableFor: 'All skin types',
    periodAfterOpening: '12',
  },
  { productType: 'medicine', nameAr: 'كونجستال أقراص', nameEn: 'Congestal Tablets', sellingPrice: '48.00' },
];

export async function downloadTemplate(locale: string) {
  const table: string[][] = [headerRow(), ...EXAMPLES.map((ex) => IMPORT_FIELDS.map((f) => ex[f.key] ?? ''))];
  await saveXlsx(table, 'cosmo-products-template.xlsx', locale === 'ar');
}

export async function downloadExport(data: ProductExport, format: 'xlsx' | 'csv', locale = 'ar') {
  const table: string[][] = [headerRow(), ...data.rows.map((r) => IMPORT_FIELDS.map((f) => safeSheetText(r[f.key] ?? '')))];
  const day = new Date().toISOString().slice(0, 10);
  if (format === 'xlsx') {
    await saveXlsx(table, `cosmo-products-${day}.xlsx`, locale === 'ar');
    return;
  }
  const Papa = (await import('papaparse')).default;
  const csv = Papa.unparse(table, { newline: '\r\n' });
  saveBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), `cosmo-products-${day}.csv`);
}

// C-116: the person's own products, with the quantity, batch, and expiry left to fill
export async function downloadOpeningSheet({ items }: OpeningProducts, locale: string) {
  const table = [
    OPENING_FIELDS.map((f) => sheetHeader(f.label)),
    ...items.map((p) => {
      const cells: Record<string, string> = { nameAr: p.nameAr, nameEn: p.nameEn, barcode: p.barcode ?? '', packSize: p.packSize ?? '', ...(!p.trackBatches && { batchNumber: NOT_NEEDED, expiryDate: NOT_NEEDED }) };
      return OPENING_FIELDS.map((f) => safeSheetText(cells[f.key] ?? ''));
    }),
  ];
  const text = OPENING_FIELDS.flatMap((f, i) => (['barcode', 'batchNumber', 'expiryDate'].includes(f.key) ? [i] : []));
  await saveXlsx(table, 'cosmo-opening-stock.xlsx', locale === 'ar', text);
}
