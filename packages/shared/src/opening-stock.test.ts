import { describe, expect, it } from 'vitest';
import { OPENING_FIELDS, matchHeaders, readExpiry, readQuantity } from './index';

describe('the sheet of opening stock (C-116)', () => {
  it('reads a quantity, and never guesses one', () => {
    for (const [text, n] of [['120', 120], ['1,200', 1200], ['١٬٢٠٠', 1200], ['١٢', 12], ['12 علبة', 12], ['12.0', 12], ['0', 0], ['—', undefined], ['', undefined], ['-5', null], ['2.5', null], ['1,5', null], ['12 3', null], ['many', null]] as const) {
      expect([text, readQuantity(text)]).toEqual([text, n]);
    }
  });
  it('reads an expiry date with the day first, or only the month', () => {
    for (const [text, d] of [['31/05/2028', '2028-05-31'], ['2028-05-31', '2028-05-31'], ['05/2028', '2028-05-31'], ['٠٢/٢٠٢٨', '2028-02-29'], ['May 2028', '2028-05-31'], ['31/02/2028', null], ['soon', null], ['—', null]] as const) {
      expect([text, readExpiry(text)]).toEqual([text, d]);
    }
  });
  it('finds the columns of a sheet from another program', () => {
    expect(matchHeaders(['اسم الصنف', 'الباركود', 'الرصيد', 'التشغيلة', 'Expiry date / تاريخ الصلاحية', 'السعر'], OPENING_FIELDS)).toEqual(['nameAr', 'barcode', 'quantity', 'batchNumber', 'expiryDate', null]);
  });
});
