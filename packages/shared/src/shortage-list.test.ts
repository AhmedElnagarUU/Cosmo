import { describe, expect, it } from 'vitest';
import { SHORTAGE_FIELDS, matchShortageHeaders, readQuantity, shortageBarcode, shortageMatchSchema, shortageNameKey } from './shortage-list';

describe('shortage list sheet', () => {
  it('finds the barcode, name, and quantity columns in Arabic or English', () => {
    expect(matchShortageHeaders(['م', 'الصنف', 'الكمية', 'ملاحظات'])).toEqual([null, 'name', 'quantity', null]);
    expect(matchShortageHeaders(['Barcode', 'Item name', 'Qty'])).toEqual(['barcode', 'name', 'quantity']);
    expect(matchShortageHeaders(SHORTAGE_FIELDS.map((f) => `${f.label.en} / ${f.label.ar}`))).toEqual(['barcode', 'name', 'quantity']);
    // A field is used by the first column only
    expect(matchShortageHeaders(['الاسم', 'اسم المنتج'])).toEqual(['name', null]);
  });

  it('reads quantities written with words or Arabic digits', () => {
    expect(readQuantity('10')).toBe(10);
    expect(readQuantity('١٠ علب')).toBe(10);
    expect(readQuantity('5 boxes')).toBe(5);
    expect(readQuantity('')).toBeNull();
    expect(readQuantity('0')).toBeNull();
    expect(readQuantity('many')).toBeNull();
  });

  it('makes Arabic spellings the same (C-97)', () => {
    const key = shortageNameKey('بَنادول  إكسترا، ٥٠٠');
    expect(key).toBe('بنادول اكسترا 500');
    expect(shortageNameKey('مضاد حيوى للأطفال - شراب')).toBe(shortageNameKey('مضاد حيوي للاطفال شراب'));
    expect(shortageNameKey('كريم مرطبة')).toBe(shortageNameKey('كريم مرطبه'));
    expect(shortageBarcode(' ٦٢٢١٠٠٠ ')).toBe('6221000');
  });

  it('accepts at most 200 rows, each with a name or a barcode', () => {
    const row = (i: number) => ({ row: i + 2, name: 'x' });
    expect(shortageMatchSchema.safeParse({ rows: Array.from({ length: 200 }, (_, i) => row(i)) }).success).toBe(true);
    expect(shortageMatchSchema.safeParse({ rows: Array.from({ length: 201 }, (_, i) => row(i)) }).success).toBe(false);
    expect(shortageMatchSchema.safeParse({ rows: [{ row: 2, name: ' ', barcode: '' }] }).success).toBe(false);
  });
});
