import { describe, expect, it } from 'vitest';
import { detectShortageColumns, isStrengthOf, parseShortageText, readSheetQuantity, readShortageItem, readShortageRows } from './shortage-list';

const short = (text: string) => parseShortageText(text).map((i) => [i.text, i.quantity]);

describe('pasted text', () => {
  it('reads the example of the plan', () => {
    expect(short('بنادول ١٠ علب، كونجستال ٥')).toEqual([['بنادول', 10], ['كونجستال', 5]]);
  });

  it.each([
    ['10 x Panadol 500mg', 'Panadol 500mg', 10],
    ['10x Panadol 500mg', 'Panadol 500mg', 10],
    ['Panadol 500mg x10', 'Panadol 500mg', 10],
    ['Panadol 500 mg × 10', 'Panadol 500 mg', 10],
    ['بنادول 500 ٣', 'بنادول 500', 3],
    ['بنادول ٥٠٠ مجم ٣', 'بنادول ٥٠٠ مجم', 3],
    ['١٠ علب بنادول', 'بنادول', 10],
    ['10 بنادول', 'بنادول', 10],
    ['3 بنادول 500', 'بنادول 500', 3],
    ['بنادول 100 علبة', 'بنادول', 100],
    ['بنادول: 50', 'بنادول', 50],
    ['بنادول = 7', 'بنادول', 7],
    ['بنادول (12)', 'بنادول', 12],
    ['بنادول - 12', 'بنادول', 12],
    ['بنادول-12', 'بنادول', 12],
    ['بنادول عدد 100', 'بنادول', 100],
    ['Panadol qty: 40', 'Panadol', 40],
    ['بنادول علبتين', 'بنادول', 2],
    ['بنادول ۵ علب', 'بنادول', 5],
    ['Augmentin 1000 mg 50', 'Augmentin 1000 mg', 50],
    ['اوجمنتين 1000 50', 'اوجمنتين 1000', 50],
    ['بيتادين 1% ٤', 'بيتادين 1%', 4],
    ['شراب 200/5 مل 6', 'شراب 200/5 مل', 6],
    ['بنادول 24 قرص 3 علب', 'بنادول 24 قرص', 3],
    ['Panadol\t10', 'Panadol', 10],
  ])('%s', (input, text, quantity) => {
    expect(short(input)).toEqual([[text, quantity]]);
  });

  it.each([
    'Panadol 500mg', 'بنادول 500 مجم', 'بنادول ٥٠٠', 'Cataflam 50', 'كريم 1%', 'كريم 0.05 %', 'دواء 2.5', 'شراب 120 مل', 'اوجمنتين 625/125',
    'بنادول 24 قرص', 'Omega 3', 'فيتامين ب 12', 'Vitamin B12', 'Panadol 20 tabs', 'ampoule 3 * 2 ml', 'بنادول', 'انسولين 100 وحدة',
  ])('no clear quantity, the name stays whole: %s', (input) => {
    expect(short(input)).toEqual([[input, null]]);
  });

  it('cartons, strips, and dozens are not our selling unit, so the person decides', () => {
    for (const x of ['بنادول 5 شريط', 'بنادول 2 كرتونة', 'Panadol 3 strips']) expect(parseShortageText(x)[0]!.quantity).toBeNull();
  });

  it('zero is not a quantity, and a long number is not one', () => {
    expect(parseShortageText('بنادول 0')[0]!.quantity).toBeNull();
    expect(parseShortageText('بنادول 0 علب')[0]!.quantity).toBeNull();
  });

  it('commas of every kind, empty items, and bullets', () => {
    expect(short('Panadol 5, Congestal 3; بنادول ٢؛ كونجستال ١،،\n\n• Brufen 4\n- Cataflam 6')).toEqual([
      ['Panadol', 5], ['Congestal', 3], ['بنادول', 2], ['كونجستال', 1], ['Brufen', 4], ['Cataflam', 6],
    ]);
    expect(short('Eltroxin 2,5 mg 3')).toEqual([['Eltroxin 2,5 mg', 3]]);
    expect(short('Panadol, 10\nCongestal، ٥ علب')).toEqual([['Panadol', 10], ['Congestal', 5]]);
  });

  it('numbers that count the lines are not quantities', () => {
    expect(short('1- بنادول 10\n2- كونجستال\n3- بروفين ٤')).toEqual([['بنادول', 10], ['كونجستال', null], ['بروفين', 4]]);
    expect(short('١) بنادول ١٠\n٢) كونجستال ٥')).toEqual([['بنادول', 10], ['كونجستال', 5]]);
    expect(short('10 - بنادول\n4 - كونجستال')).toEqual([['بنادول', 10], ['كونجستال', 4]]);
  });

  it('a barcode is kept apart', () => {
    expect(parseShortageText('6221000000017 Panadol 10')).toMatchObject([{ barcode: '6221000000017', text: 'Panadol', quantity: 10 }]);
    expect(parseShortageText('٦٢٢١٠٠٠٠٠٠٠١٧')).toMatchObject([{ barcode: '6221000000017', quantity: null }]);
  });

  it('leaves out the time and the sender of a WhatsApp message', () => {
    const items = parseShortageText('[12/25/26, 10:30:11 AM] د. أحمد: بنادول ١٠\n25/12/2026, 10:31 - Pharmacy X: Congestal 5');
    expect(items.map((i) => [i.text, i.quantity])).toEqual([['بنادول', 10], ['Congestal', 5]]);
    expect(JSON.stringify(items)).not.toMatch(/أحمد|Pharmacy/);
  });

  it('nothing readable gives no items', () => {
    expect(parseShortageText(' \n - \n،')).toEqual([]);
  });

  it('a lone number may still be the strength, once the product is known', () => {
    expect(parseShortageText('Concor 5')[0]).toMatchObject({ quantity: 5, unsure: true });
    for (const x of ['Concor 5mg 5', 'Concor 5 علب', '5 Concor', 'Concor, 5']) expect(parseShortageText(x)[0]).toMatchObject({ quantity: 5, unsure: false });
    expect([isStrengthOf(5, '5 mg'), isStrengthOf(5, '٥ مجم'), isStrengthOf(5, '500 mg'), isStrengthOf(5, null), isStrengthOf(null, '5 mg')]).toEqual([true, true, false, false, false]);
  });

  it('keeps what was written', () => {
    expect(readShortageItem('بنادول  ١٠ علب').written).toBe('بنادول ١٠ علب');
  });

  it('is quick with a very long text', () => {
    const start = Date.now();
    parseShortageText(('بنادول ' + '5 '.repeat(200) + '\n').repeat(500));
    parseShortageText('x '.repeat(50_000));
    parseShortageText('1'.repeat(100_000));
    expect(Date.now() - start).toBeLessThan(3000);
  });
});

describe('sheet columns', () => {
  const cols = (t: string[][]) => detectShortageColumns(t);

  it('Arabic and English names in any order', () => {
    expect(cols([['الكمية المطلوبة', 'اسم الصنف', 'الباركود'], ['5', 'بنادول', '6221000000017']])).toEqual({ headerRow: 0, name: 1, barcode: 2, quantity: 0 });
    expect(cols([['Barcode / الباركود', 'Name / الاسم', 'Quantity / الكمية'], ['', 'Panadol', '5']])).toEqual({ headerRow: 0, name: 1, barcode: 0, quantity: 2 });
    expect(cols([['Item', 'Qty'], ['Panadol', '5']])).toMatchObject({ headerRow: 0, name: 0, quantity: 1 });
  });

  it('"المطلوب" says quantity only when nothing else does', () => {
    expect(cols([['م', 'اسم الصنف المطلوب', 'السعر', 'كود الباركود', 'الكميه المطلوبه'], ['1', 'بنادول', '30', '6221000000017', '5']])).toEqual({ headerRow: 0, name: 1, barcode: 3, quantity: 4 });
    expect(cols([['الصنف', 'المطلوب'], ['بنادول', '5']])).toMatchObject({ name: 0, quantity: 1 });
  });

  it('a title, empty rows, serial numbers, stock, and price around the real columns', () => {
    const t = [
      ['نواقص صيدلية النور'], [],
      ['م', 'الصنف', 'السعر', 'الرصيد', 'العدد'],
      ['1', 'بنادول', '50', '0', '10'],
      ['2', 'كونجستال', '30', '1', '5'],
    ];
    expect(cols(t)).toEqual({ headerRow: 2, name: 1, barcode: null, quantity: 4 });
    expect(readShortageRows(t, cols(t)).map((r) => [r.text, r.quantity])).toEqual([['بنادول', 10], ['كونجستال', 5]]);
  });

  it('no header row: the cells show which column is which', () => {
    const t = [['1', '6221000000017', 'بنادول اكسترا', '5'], ['2', '6221000000024', 'كونجستال', '12'], ['3', '6221000000031', 'بروفين 400', '3']];
    expect(cols(t)).toEqual({ headerRow: null, name: 2, barcode: 1, quantity: 3 });
    expect(readShortageRows(t, cols(t))).toHaveLength(3);
  });

  it('one column, with and without a header', () => {
    expect(cols([['النواقص'], ['بنادول 10 علب'], ['كونجستال']])).toMatchObject({ headerRow: 0, name: 0, quantity: null });
    const t = [['بنادول 10 علب'], ['Concor 5'], ['']];
    expect(cols(t)).toMatchObject({ headerRow: null, name: 0, quantity: null });
    expect(readShortageRows(t, cols(t)).map((r) => [r.text, r.quantity])).toEqual([['بنادول', 10], ['Concor 5', null]]);
  });

  it('a product with the word "item" or "دواء" in its name is not a header', () => {
    expect(cols([['دواء الكحة شراب 120 مل', '5'], ['بنادول', '3']])).toMatchObject({ headerRow: null, name: 0, quantity: 1 });
  });

  it('unknown column names, and a code column with barcodes in it', () => {
    expect(cols([['كود', 'التفاصيل', 'محتاج'], ['6221000000017', 'بنادول', '5'], ['6221000000024', 'كونجستال', '9']])).toMatchObject({ name: 1, barcode: 0, quantity: 2 });
  });

  it('nothing useful', () => {
    expect(cols([])).toEqual({ headerRow: null, name: null, barcode: null, quantity: null });
    expect(cols([['5'], ['6']])).toMatchObject({ name: null });
  });

  it('quantity cells', () => {
    expect(['12', '١٢', '12.0', '12 علبة', '3 boxes'].map(readSheetQuantity)).toEqual([12, 12, 12, 12, 3]);
    expect(['', '0', '-3', '2.5', '5 شريط', 'كتير', undefined].map((x) => readSheetQuantity(x))).toEqual([null, null, null, null, null, null, null]);
  });
});
