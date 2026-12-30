import { IMPORT_FIELDS, IMPORT_MAX_FILE_BYTES, IMPORT_MAX_ROWS, numberCellText, safeSheetText, sheetHeader, type ProductExport } from '@cosmo/shared';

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

export interface SheetExtraField {
  id: string;
  nameEn: string;
  nameAr: string;
}

function headerRow(extraFields: SheetExtraField[]): string[] {
  return [...IMPORT_FIELDS.map((f) => sheetHeader(f.label)), ...extraFields.map((e) => `${e.nameEn} / ${e.nameAr}`)];
}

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

export async function saveXlsx(table: string[][], fileName: string, rtl: boolean) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const header = table[0] ?? [];
  const data = table.map((r, i) => r.map((v) => (i === 0 ? { value: v, fontWeight: 'bold' as const } : v)));
  const blob = await writeXlsxFile(data as never, {
    columns: header.map((h) => ({ width: Math.min(40, Math.max(14, h.length + 2)) })),
    rightToLeft: rtl,
  }).toBlob();
  saveBlob(blob, fileName);
}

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
];

export async function downloadTemplate(extraFields: SheetExtraField[], locale: string) {
  const table: string[][] = [headerRow(extraFields)];
  for (const ex of EXAMPLES) {
    table.push([...IMPORT_FIELDS.map((f) => ex[f.key] ?? ''), ...extraFields.map(() => '')]);
  }
  await saveXlsx(table, 'cosmo-products-template.xlsx', locale === 'ar');
}

export async function downloadExport(data: ProductExport, format: 'xlsx' | 'csv', locale = 'ar') {
  const table: string[][] = [headerRow(data.extraFields)];
  const keys = [...IMPORT_FIELDS.map((f) => f.key as string), ...data.extraFields.map((e) => `extra:${e.id}`)];
  for (const r of data.rows) table.push(keys.map((k) => safeSheetText(r[k] ?? '')));
  const day = new Date().toISOString().slice(0, 10);
  if (format === 'xlsx') {
    await saveXlsx(table, `cosmo-products-${day}.xlsx`, locale === 'ar');
    return;
  }
  const Papa = (await import('papaparse')).default;
  const csv = Papa.unparse(table, { newline: '\r\n' });
  saveBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), `cosmo-products-${day}.csv`);
}
