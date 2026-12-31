import { beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { newWorld, type World } from './world';

// Opening stock from a sheet (C-116, STK-24)

const { app, ownerDb } = setup();
let w: World;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
}, 60_000);

type Row = Record<string, string>;
const send = async (rows: Row[], opts: { skipBadRows?: boolean; preview?: boolean; by?: World['owner'] } = {}) =>
  (await (opts.by ?? w.as.stock_manager).post(`/api/v1/stock/opening${opts.preview ? '/preview' : ''}`, { fileName: 'stock.xlsx', skipBadRows: opts.skipBadRows ?? false, rows: rows.map((values, i) => ({ row: i + 2, values })) }).expect(200)).body;
const stockOf = async (id: string) => (await w.owner.get(`/api/v1/products/${id}`).expect(200)).body.stock.onHand as number;
const batchesOf = async (id: string) => ((await w.owner.get(`/api/v1/products/${id}/batches`).expect(200)).body.items as Array<{ batchNumber: string | null; expiryDate: string | null; sellable: number }>).map((b) => [b.batchNumber, b.expiryDate, b.sellable]);
let n = 0;
async function product(nameEn: string, more: object = {}) {
  const r = await w.owner.post('/api/v1/products', { productType: 'medicine', nameAr: `منتج ${++n}`, nameEn, sellingPrice: '10.00', ...more });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}

describe('opening stock from a sheet (C-116)', () => {
  it('shows first, then saves once, also with two taps', async () => {
    const a = await product('Open A', { barcode: '622100000001' });
    const b = await product('Open B', { trackBatches: false });
    const rows: Row[] = [
      { barcode: '٦٢٢١٠٠٠٠٠٠٠١', quantity: '1,200', batchNumber: 'A1', expiryDate: '05/2090' },
      { barcode: '622100000001', quantity: '30', batchNumber: 'A2', expiryDate: '15/06/2085' },
      { nameEn: 'open b', quantity: '7', batchNumber: '—', expiryDate: '—' },
      { nameEn: 'Not here', quantity: '0' },
    ];
    const seen = await send(rows, { preview: true });
    expect(seen).toMatchObject({ saved: false, counts: { products: 2, units: 1237, problems: 0 }, already: [], problems: [] });
    // "2090" is far away: the person is asked to look
    expect(seen.notices).toHaveLength(2);
    expect(seen.lines[0]).toMatchObject({ row: 2, quantity: 1200, batchNumber: 'A1', expiryDate: '2090-05-31' });
    expect(await stockOf(a)).toBe(0);

    const two = await Promise.all([send(rows), send(rows)]);
    expect(two.map((r) => r.counts.products).sort()).toEqual([0, 2]);
    expect(await stockOf(a)).toBe(1230);
    expect(await batchesOf(a)).toEqual([['A2', '2085-06-15', 30], ['A1', '2090-05-31', 1200]]);
    expect(await stockOf(b)).toBe(7);

    // One activity entry and one alert for the whole sheet, and a movement for each batch
    const log = (await w.owner.get('/api/v1/activity').expect(200)).body.items.filter((x: { action: string }) => x.action === 'opening_stock_imported');
    expect(log).toHaveLength(1);
    const alerts = (await w.owner.get('/api/v1/notifications').expect(200)).body.items.filter((x: { type: string }) => x.type === 'stock_adjusted');
    expect(alerts).toHaveLength(1);
    const moves = (await w.owner.get(`/api/v1/products/${a}/movements`).expect(200)).body.items;
    expect(moves.map((m: { type: string }) => m.type)).toEqual(['opening', 'opening']);
  });

  it('never touches a product whose stock already started', async () => {
    const id = await w.product('Started', { stock: 5 });
    const r = await send([{ nameEn: 'Started', quantity: '100' }]);
    expect(r).toMatchObject({ saved: true, counts: { products: 0 }, already: [{ row: 2, name: { nameEn: 'Started' } }] });
    expect(await stockOf(id)).toBe(5);
  });

  it('says what is wrong, and a product with one bad row gets nothing until it is right', async () => {
    const a = await product('Bad A');
    const ok = await product('Good', { trackBatches: false });
    await product('Twice', { trackBatches: false });
    const rows: Row[] = [
      { nameEn: 'Bad A', quantity: '5', batchNumber: 'X1', expiryDate: '05/2027' },
      { nameEn: 'Bad A', quantity: '5', batchNumber: 'X2', expiryDate: '05/2020' },
      { nameEn: 'Good', quantity: '3' },
      { nameEn: 'Unknown', quantity: '3' },
      { nameEn: 'Twice', quantity: '1' },
      { nameEn: 'Twice', quantity: '2' },
      { quantity: '2' },
      { nameEn: 'Bad A', quantity: '2.5', batchNumber: 'x1' },
      { nameEn: 'Bad A', batchNumber: 'X9', expiryDate: 'soon' },
    ];
    const r = await send(rows);
    expect(r).toMatchObject({ saved: false, counts: { products: 1, problems: 8 } });
    expect(await stockOf(ok)).toBe(0);
    const fields = (row: number) => r.problems.filter((p: { row: number }) => p.row === row).map((p: { field: string | null }) => p.field);
    expect([2, 3, 5, 6, 7, 8, 9, 10].map(fields)).toEqual([[null], ['expiryDate'], ['nameEn'], [null], [null], [null], ['quantity', 'expiryDate', 'batchNumber'], ['quantity', 'expiryDate']]);

    expect(await send(rows, { skipBadRows: true })).toMatchObject({ saved: true, counts: { products: 1, units: 3 } });
    expect([await stockOf(ok), await stockOf(a)]).toEqual([3, 0]);
    // The corrected sheet adds only what is missing
    const fixed = await send([{ ...rows[0]! }, { ...rows[1]!, expiryDate: '05/2028' }, rows[2]!]);
    expect(fixed).toMatchObject({ saved: true, counts: { products: 1, units: 10 }, already: [{ row: 4 }] });
    expect(await stockOf(a)).toBe(10);
  });

  it('finds a product by its Arabic name and pack size, and never guesses', async () => {
    const small = await product('Same', { nameAr: 'نفس الاسم', packSize: '10', trackBatches: false });
    await product('Same', { nameAr: 'نفس الاسم', packSize: '20', trackBatches: false });
    expect((await send([{ nameAr: 'نفس الاسم', quantity: '1' }])).problems).toMatchObject([{ field: 'barcode' }]);
    expect(await send([{ nameAr: 'نفس الأسم', packSize: '10', quantity: '4' }])).toMatchObject({ saved: true, counts: { products: 1 } });
    expect(await stockOf(small)).toBe(4);
    // An unknown barcode is not the product with that name and another barcode
    await product('Coded', { barcode: '111', trackBatches: false });
    expect((await send([{ barcode: '222', nameEn: 'Coded', quantity: '1' }])).problems).toMatchObject([{ field: 'barcode' }]);
  });

  it('another pack size, two names of two products, and a switched-off product are problems', async () => {
    const pack = await product('Packed', { nameAr: 'معبأ', packSize: '24 tablets', trackBatches: false });
    await product('Other one', { nameAr: 'منتج آخر', trackBatches: false });
    const off = await product('Old copy', { trackBatches: false });
    await w.owner.post(`/api/v1/products/${off}/deactivate`).expect(200);
    const r = await send([
      { nameEn: 'Packed', packSize: '48 قرص', quantity: '5' },
      { nameEn: 'Packed', nameAr: 'منتج آخر', quantity: '5' },
      { nameEn: 'Old copy', quantity: '5' },
    ]);
    expect(r.problems.map((p: { row: number; field: string }) => [p.row, p.field])).toEqual([[2, 'packSize'], [3, 'nameEn'], [4, 'nameEn']]);
    // The same pack, written in another way. And a new product with the name of the switched-off one.
    const fresh = await product('Old copy', { trackBatches: false });
    expect(await send([{ nameEn: 'Packed', packSize: '٢٤ قرص', quantity: '5' }, { nameEn: 'Old copy', quantity: '6' }])).toMatchObject({ saved: true, counts: { products: 2 } });
    expect([await stockOf(pack), await stockOf(fresh), await stockOf(off)]).toEqual([5, 6, 0]);
  });

  it('asks about the first day of a month, which Excel writes for "05/2028"', async () => {
    await product('First day');
    const month = new Date().toISOString().slice(0, 7);
    const line = { nameEn: 'First day', quantity: '1', batchNumber: 'F' };
    const later = await send([{ ...line, expiryDate: '2028-05-01' }], { preview: true });
    expect(later.counts.problems).toBe(0);
    expect(later.notices[0].message.en).toContain('31/05/2028');
    expect((await send([{ ...line, expiryDate: '2028-05-02' }], { preview: true })).notices).toEqual([]);
    // Still good until the end of this month: the answer says which date to write
    if (new Date().getUTCDate() > 2) expect((await send([{ ...line, expiryDate: `${month}-01` }], { preview: true })).problems[0].message.en).toContain(month.slice(5));
  });

  it('the sheet to fill has only the products without stock, of this wholesaler', async () => {
    const other = await newWorld(ownerDb, app);
    const list = async (by: World['owner']) => (await by.get('/api/v1/stock/opening/products').expect(200)).body;
    expect(await list(other.owner)).toEqual({ items: [], already: 0 });
    const mine = (await list(w.owner)).items.map((p: { nameEn: string }) => p.nameEn);
    expect(mine).toEqual(expect.arrayContaining(['Twice', 'Coded']));
    expect(mine).not.toContain('Good');
    // Another wholesaler cannot reach these products by their name
    expect((await send([{ nameEn: 'Coded', quantity: '1' }], { by: other.owner })).problems).toHaveLength(1);
  });

  it('adds 1,000 products in a few seconds', async () => {
    const names = Array.from({ length: 1000 }, (_, i) => `Many ${i}`);
    await w.owner.post('/api/v1/products/import', { fileName: 'x', mode: 'add', createMissingLists: true, skipBadRows: false, defaultType: 'medicine', rows: names.map((x, i) => ({ row: i + 2, values: { nameAr: x, nameEn: x, sellingPrice: '5' } })) }).expect(200);
    const start = Date.now();
    expect(await send(names.map((nameEn) => ({ nameEn, quantity: '10', batchNumber: 'B', expiryDate: '05/2029' })))).toMatchObject({ saved: true, counts: { products: 1000, units: 10_000 } });
    expect(Date.now() - start).toBeLessThan(10_000);
  }, 40_000);
});
