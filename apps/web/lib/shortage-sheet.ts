import { SHORTAGE_FIELDS, SHORTAGE_MAX_FILE_BYTES, SHORTAGE_MAX_ROWS, sheetHeader } from '@cosmo/shared';
import { readSheet, saveXlsx, type OpenedSheet } from './product-sheet';

// Shortage list sheets (docs/sub-plans/11-order-from-shortage-list.md).
// Read in the browser with the product import's reader; the file never leaves the device (C-96).

export const readShortageSheet = (file: File): Promise<OpenedSheet> => readSheet(file, { maxRows: SHORTAGE_MAX_ROWS, maxBytes: SHORTAGE_MAX_FILE_BYTES });

const EXAMPLES = [
  ['6221000123456', 'بنادول اكسترا', '10'],
  ['', 'كريم نيفيا ٢٠٠ مل', '5'],
];

export async function downloadShortageTemplate(locale: string) {
  await saveXlsx([SHORTAGE_FIELDS.map((f) => sheetHeader(f.label)), ...EXAMPLES], 'cosmo-shortage-list-template.xlsx', locale === 'ar');
}
