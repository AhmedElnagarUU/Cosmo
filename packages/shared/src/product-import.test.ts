import { describe, expect, it } from 'vitest';
import {
  IMPORT_FIELDS,
  matchHeaders,
  numberCellText,
  readDate,
  readMoney,
  readProductType,
  readStorage,
  readWholeNumber,
  readYesNo,
  safeSheetText,
  sheetHeader,
} from './product-import';

describe('matchHeaders', () => {
  it('matches Arabic, English, and template headers', () => {
    expect(matchHeaders(['اسم الصنف', 'Name', 'Barcode', 'السعر', 'سعر التكلفة', 'الشركة', 'something else'])).toEqual([
      'nameAr', 'nameEn', 'barcode', 'sellingPrice', 'costPrice', 'brand', null,
    ]);
    expect(matchHeaders(IMPORT_FIELDS.map((f) => sheetHeader(f.label)))).toEqual(IMPORT_FIELDS.map((f) => f.key));
    expect(matchHeaders(['  PACK SIZE ', 'Selling-Price'])).toEqual(['packSize', 'sellingPrice']);
  });

  it('uses a field once, and matches extra fields by name', () => {
    expect(matchHeaders(['Name', 'Name', 'Country of origin / بلد المنشأ'], [{ id: 'f1', nameEn: 'Country of origin', nameAr: 'بلد المنشأ' }])).toEqual([
      'nameEn', null, 'extra:f1',
    ]);
  });
});

describe('cell readers', () => {
  it('reads prices in common forms', () => {
    expect(readMoney('52.5')).toBe('52.50');
    expect(readMoney('1,250.50')).toBe('1250.50');
    expect(readMoney('١٢٥٠٫٥')).toBe('1250.50');
    expect(readMoney('40 EGP')).toBe('40.00');
    expect(readMoney('40 ج.م')).toBe('40.00');
    expect(readMoney('')).toBeUndefined();
    expect(readMoney('free')).toBeNull();
    expect(readMoney('-3')).toBeNull();
    expect(readMoney('1.234')).toBeNull();
  });

  it('reads yes/no, type, storage, months, and dates', () => {
    expect(readYesNo('نعم')).toBe(true);
    expect(readYesNo('NO')).toBe(false);
    expect(readYesNo('maybe')).toBeNull();
    expect(readProductType('دواء')).toBe('medicine');
    expect(readProductType('Cosmetics')).toBe('cosmetic');
    expect(readProductType('food')).toBeNull();
    expect(readStorage('ثلاجة')).toBe('fridge');
    expect(readStorage('Room')).toBe('room');
    expect(readWholeNumber('١٢ شهر')).toBe(12);
    expect(readDate('31/12/2026')).toBe('2026-12-31');
    expect(readDate('2026-02-30')).toBeNull();
  });

  it('keeps every digit of a long barcode and cleans float noise', () => {
    expect(numberCellText(6221234567891)).toBe('6221234567891');
    expect(numberCellText(52.499999999999)).toBe('52.5');
  });

  it('stops text from running as a formula', () => {
    expect(safeSheetText('=1+1')).toBe("'=1+1");
    expect(safeSheetText('Panadol')).toBe('Panadol');
  });
});
