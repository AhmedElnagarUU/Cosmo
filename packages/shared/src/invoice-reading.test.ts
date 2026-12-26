import { describe, expect, it } from 'vitest';
import { checkInvoice, compareTotals, readPrintedDate, readPrintedNumber, type RawInvoice, type RawInvoiceLine } from './invoice-reading';

const TODAY = '2026-12-10';
const line = (over: Partial<RawInvoiceLine> = {}): RawInvoiceLine => ({
  name: 'Panadol Extra', barcode: null, quantity: '10', bonus: null, publicPrice: null, discount: null, unitCost: '20.00', lineTotal: '200.00', batch: 'A1', expiry: '06/2028', ...over,
});
const invoice = (over: Partial<RawInvoice> = {}): RawInvoice => ({
  isInvoice: true, invoiceNumber: '778', invoiceDate: '01/12/2026', total: '200.00', tax: null, discount: null, lines: [line()], ...over,
});
const one = (over: Partial<RawInvoiceLine>, tracked = true) => checkInvoice(invoice({ lines: [line(over)] }), TODAY, () => tracked).lines[0]!;
const marks = (over: Partial<RawInvoiceLine>, tracked = true) => one(over, tracked).problems.map((p) => `${p.field}:${p.code}:${p.level}`);

describe('reading printed values', () => {
  it('numbers with Arabic digits and separators', () => {
    const n = (t: string) => readPrintedNumber(t)?.value ?? null;
    expect(n('١٬٢٣٤٫٥٠')).toBe(1234.5);
    expect(n('1,234.50')).toBe(1234.5);
    expect(n('1.234,50')).toBe(1234.5);
    expect(n('1,000')).toBe(1000);
    expect(n('12,50')).toBe(12.5);
    expect(n('150.00 ج.م')).toBe(150);
    for (const bad of ['', '-5', 'ten', '1.2.3', '12a', '1e5', '99999999999']) expect(n(bad)).toBeNull();
  });
  it('dates are day first, and a month means its last day', () => {
    const d = (t: string) => readPrintedDate(t)?.date ?? null;
    expect(d('05/03/2028')).toBe('2028-03-05');
    expect(d('٠٦/٢٠٢٨')).toBe('2028-06-30');
    expect(d('02/28')).toBe('2028-02-29');
    expect(d('2028-02')).toBe('2028-02-29');
    expect(d('2028-06-15')).toBe('2028-06-15');
    expect(d('Jun 2028')).toBe('2028-06-30');
    expect(d('062028')).toBe('2028-06-30');
    for (const bad of ['', '31/06/2028', '30/02/2028', '13/2028', '05/31/2028', '2028', '1/2/3/4', '00/2028']) expect(d(bad)).toBeNull();
  });
});

describe('checking an invoice', () => {
  it('a clean invoice has no marks', () => {
    const r = checkInvoice(invoice(), TODAY);
    expect(r).toMatchObject({ invoiceNumber: '778', invoiceDate: '2026-12-01', total: '200.00', problems: [], totals: { status: 'same' } });
    expect(r.lines[0]).toMatchObject({ quantity: 10, costPrice: '20.00', batchNumber: 'A1', expiryDate: '2028-06-30', monthOnly: true, problems: [] });
  });
  it('quantity must be a whole number above zero', () => {
    for (const quantity of ['1.5', '0', '-3', 'abc', '99999999']) {
      expect(one({ quantity }).quantity).toBeNull();
      expect(marks({ quantity })).toContain('quantity:invalid:fix');
    }
    expect(marks({ quantity: null })).toContain('quantity:missing:fix');
    expect(marks({ quantity: '1.000', lineTotal: null })).toContain('quantity:decimals:check');
  });
  it('cost must be money, and is never guessed silently', () => {
    expect(marks({ unitCost: 'x', lineTotal: null })).toEqual(['costPrice:invalid:fix']);
    expect(marks({ unitCost: null, lineTotal: null })).toEqual(['costPrice:missing:fix']);
    expect(one({ unitCost: null }).costPrice).toBe('20.00');
    expect(marks({ unitCost: null })).toEqual(['costPrice:calculated:check']);
    expect(marks({ unitCost: '20.005', lineTotal: null })).toEqual(['costPrice:rounded:check']);
    expect(marks({ unitCost: '0.00', lineTotal: null })).toEqual(['costPrice:free:fix']);
  });
  it('a line total that does not add up is marked with both numbers', () => {
    expect(one({ lineTotal: '210.00' }).problems).toEqual([{ field: 'costPrice', code: 'line_total', level: 'check', values: { printed: '210.00', counted: '200.00' } }]);
    // 3 x 33.33 = 99.99, only rounding
    expect(marks({ quantity: '3', unitCost: '33.33', lineTotal: '100.00' })).toEqual([]);
  });
  it('free units are counted, and the cost is spread over all units (C-102)', () => {
    const l = one({ quantity: '10', bonus: '2', unitCost: '12.00', lineTotal: '120.00' });
    expect(l).toMatchObject({ quantity: 12, costPrice: '10.00' });
    expect(l.problems.map((p) => p.code)).toEqual(['bonus', 'bonus_cost']);
    expect(one({ quantity: '١٠+٢', unitCost: '12.00', lineTotal: null })).toMatchObject({ quantity: 12, costPrice: '10.00' });
    expect(marks({ bonus: 'strip' })).toContain('quantity:bonus_unclear:check');
    expect(one({ quantity: '0', bonus: '3', unitCost: null, lineTotal: '0' })).toMatchObject({ quantity: 3, costPrice: null, problems: [{ code: 'free', level: 'fix' }] });
  });
  it('a discount is always marked, and a public price is never taken as the cost', () => {
    expect(marks({ publicPrice: '25.00', discount: '20%' })).toEqual(['costPrice:discount:check']);
    expect(one({ publicPrice: '25.00', unitCost: '25.00', discount: '20%' })).toMatchObject({ costPrice: '20.00', problems: [{ code: 'before_discount', level: 'check' }] });
    expect(one({ publicPrice: '25.00', unitCost: '25.00', discount: '20%', lineTotal: null })).toMatchObject({ costPrice: null, problems: [{ code: 'before_discount', level: 'fix' }] });
    expect(marks({ discount: '0%' })).toEqual([]);
  });
  it('batch and expiry are needed only with batch tracking (C-13, C-55)', () => {
    expect(marks({ batch: null, expiry: null })).toEqual(['batchNumber:missing:fix', 'expiryDate:missing:fix']);
    expect(marks({ expiry: '10/12/2026' })).toEqual(['expiryDate:past:fix']);
    expect(marks({ expiry: '11/2026' })).toEqual(['expiryDate:past:fix']);
    expect(marks({ expiry: '12/2026' })).toEqual([]);
    expect(marks({ expiry: '31/06/2028' })).toEqual(['expiryDate:invalid:fix']);
    expect(marks({ expiry: '06/2082' })).toEqual(['expiryDate:far:check']);
    expect(marks({ batch: 'x'.repeat(65) })).toEqual(['batchNumber:invalid:fix']);
    expect(one({ batch: 'A', expiry: 'bad' }, false)).toMatchObject({ batchNumber: null, expiryDate: null, problems: [] });
  });
  it('the header is checked too, and tax is shown but never spread over the lines', () => {
    const r = checkInvoice(invoice({ invoiceNumber: null, invoiceDate: '01/01/2027', total: 'x', tax: '14.00' }), TODAY);
    expect(r.problems.map((p) => p.field + ':' + p.code)).toEqual(['invoiceNumber:missing', 'invoiceDate:future', 'total:invalid']);
    expect(r).toMatchObject({ totals: null, tax: '14.00' });
  });
  it('totals: same, only rounding, or different', () => {
    const l = (quantity: number, costPrice: string) => ({ quantity, costPrice });
    expect(compareTotals([l(3, '33.33')], '100.00')).toMatchObject({ status: 'rounding', lines: '99.99', difference: '-0.01' });
    expect(compareTotals([l(1, '99.00')], '100.00').status).toBe('different');
    expect(compareTotals([l(10000, '1.00')], '10001.00').status).toBe('different');
    expect(compareTotals([l(2, '50.00'), { quantity: null, costPrice: '3.00' }], '100').status).toBe('same');
    expect(checkInvoice(invoice({ total: '250.00' }), TODAY).totals).toMatchObject({ status: 'different', invoice: '250.00', lines: '200.00' });
  });
  it('empty rows are left out', () => {
    const empty = line({ name: ' ', quantity: null, unitCost: null, lineTotal: null });
    expect(checkInvoice(invoice({ lines: [empty, line()] }), TODAY).lines).toHaveLength(1);
  });
});
