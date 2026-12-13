import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';

// Order from a shortage list, step 1 without the LLM (docs/sub-plans/11-order-from-shortage-list.md)

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: Awaited<ReturnType<typeof newWholesaler>>;
let keeper: Client;
let sales: Client;
let pharmacyA: Client;
let pharmacyB: Client;
let customerA: string;
let base: Record<string, unknown>;

async function employee(role: string) {
  const phone = uniquePhone();
  const r = await w.owner.post('/api/v1/employees', { name: role, phone, roles: [role] });
  return firstLogin(app, w.loginCode, phone, r.body.temporaryPassword);
}
async function customer(name: string) {
  const c = await w.owner.post('/api/v1/customers', { businessName: name, contactPerson: 'X', phone: uniquePhone(), address: 'Y' });
  return { id: c.body.customer.id as string, client: await firstLogin(app, w.loginCode, c.body.firstLogin.phone, c.body.firstLogin.temporaryPassword) };
}
async function product(nameAr: string, nameEn: string, stock: number, barcode?: string) {
  const r = await keeper.post('/api/v1/products', { ...base, nameAr, nameEn, barcode, trackBatches: false, cosmetic: {} });
  expect(r.status).toBe(201);
  if (stock) await keeper.post('/api/v1/stock/adjustments', { productId: r.body.id, countedQuantity: stock, reason: 'Opening' }).expect(201);
  return r.body.id as string;
}

const ids: Record<string, string> = {};
const match = (c: Client, rows: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) =>
  c.post('/api/v1/shortage-lists/match', { rows: rows.map((r, i) => ({ row: i + 2, ...r })), ...extra });

beforeAll(async () => {
  w = await newWholesaler(ownerDb, app);
  keeper = await employee('stock_manager');
  sales = await employee('sales');
  const a = await customer('Pharmacy A');
  customerA = a.id;
  pharmacyA = a.client;
  pharmacyB = (await customer('Pharmacy B')).client;
  const brandId = (await keeper.post('/api/v1/brands', { nameAr: 'ب', nameEn: 'B' })).body.id;
  const categoryId = (await keeper.post('/api/v1/categories', { nameAr: 'ف', nameEn: 'C' })).body.id;
  base = { productType: 'cosmetic', brandId, categoryId, unit: 'box', packSize: '1', costPrice: '7.00', sellingPrice: '10.00' };
  ids.cream = await product('كريم مرطّب للأطفال', 'Baby Moisturizing Cream', 20, '6221000000901');
  ids.shampoo200 = await product('شامبو سيلفر ٢٠٠ مل', 'Silver Shampoo 200 ml', 10);
  ids.shampoo400 = await product('شامبو سيلفر ٤٠٠ مل', 'Silver Shampoo 400 ml', 10);
  ids.lotion = await product('لوشن إيفا', 'Eva Lotion', 0, '6221000000902');
  ids.soap = await product('صابونة زيتون', 'Olive Soap', 5);
});

describe('order from a shortage list (CUS-17, SAL-06, C-93)', () => {
  it('only a customer, or sales for a chosen customer, can match a list', async () => {
    await keeper.post('/api/v1/shortage-lists/match', { rows: [{ row: 2, name: 'x' }] }).expect(403);
    // Sales must choose the customer first
    await sales.post('/api/v1/shortage-lists/match', { rows: [{ row: 2, name: 'x' }] }).expect(400);
    await sales.post('/api/v1/shortage-lists/match', { customerId: customerA, rows: [{ row: 2, name: 'x' }] }).expect(200);
    await pharmacyA.post('/api/v1/shortage-lists/match', { rows: [] }).expect(400);
  });

  it('matches by barcode, by name with other Arabic spellings, and by search; shows no stock numbers (C-56, C-97)', async () => {
    const r = await match(pharmacyA, [
      { barcode: '6221000000901', name: 'anything', quantity: 3 },
      // Other spellings: no shadda, ه for ة style, ى for ي, extra spaces
      { name: 'كريم  مرطب للاطفال', quantity: 2 },
      { name: 'شامبو سيلفر' },
      { name: 'صابونه' },
      { name: 'لوشن ايفا', quantity: 1 },
      { name: 'شيء غير موجود تماما' },
    ]);
    expect(r.status).toBe(200);
    const rows = r.body.rows;
    expect(rows[0]).toMatchObject({ row: 2, status: 'found', matchedBy: 'barcode', quantity: 3, product: { id: ids.cream, inStock: true } });
    expect(rows[1]).toMatchObject({ status: 'found', matchedBy: 'name', product: { id: ids.cream } });
    expect(rows[2].status).toBe('choose');
    expect(rows[2].candidates.map((c: { id: string }) => c.id).sort()).toEqual([ids.shampoo200, ids.shampoo400].sort());
    expect(rows[3]).toMatchObject({ status: 'found', matchedBy: 'search', product: { id: ids.soap } });
    expect(rows[4]).toMatchObject({ status: 'out_of_stock', product: { id: ids.lotion, inStock: false } });
    expect(rows[5]).toMatchObject({ status: 'not_found', product: null, candidates: [] });
    expect(r.body.counts).toEqual({ found: 3, choose: 1, not_found: 1, out_of_stock: 1 });
    const text = JSON.stringify(r.body);
    for (const hidden of ['onHand', 'reserved', 'available', 'costPrice', 'sellingPrice']) expect(text).not.toContain(hidden);
  });

  it('remembers a confirmed name for that customer only (C-97)', async () => {
    const row = [{ name: 'شامبو سيلفر الكبير', quantity: 4 }];
    expect((await match(pharmacyA, row)).body.rows[0].status).toBe('choose');

    await pharmacyA.post('/api/v1/shortage-lists/confirm', { choices: [{ name: 'شامبو سيلفر الكبير', productId: ids.shampoo400 }] }).expect(200);
    const again = (await match(pharmacyA, [{ name: 'شامبو سلفر الكبير' }, { name: 'شامبو  سيلفر الكبير!' }])).body.rows;
    expect(again[1]).toMatchObject({ status: 'found', matchedBy: 'remembered', product: { id: ids.shampoo400 } });
    // Another customer does not get pharmacy A's names
    expect((await match(pharmacyB, row)).body.rows[0].status).toBe('choose');

    // Confirmed again for another product: the name now points there
    await pharmacyA.post('/api/v1/shortage-lists/confirm', { choices: [{ name: 'شامبو سيلفر الكبير', productId: ids.shampoo200 }] }).expect(200);
    expect((await match(pharmacyA, row)).body.rows[0].product.id).toBe(ids.shampoo200);
  });

  it('a sales employee confirms names for the customer they chose (SAL-06)', async () => {
    await sales.post('/api/v1/shortage-lists/confirm', { choices: [{ name: 'صابون' }] }).expect(400);
    await sales.post('/api/v1/shortage-lists/confirm', { choices: [{ name: 'الصابونة الخضراء', productId: ids.soap }] }).expect(400);
    await sales.post('/api/v1/shortage-lists/confirm', { customerId: customerA, choices: [{ name: 'الصابونة الخضراء', productId: ids.soap }] }).expect(200);
    const r = await match(pharmacyA, [{ name: 'الصابونه الخضراء' }]);
    expect(r.body.rows[0]).toMatchObject({ status: 'found', matchedBy: 'remembered', product: { id: ids.soap } });
  });

  it('never matches or remembers another wholesaler\'s products', async () => {
    const other = await newWholesaler(ownerDb, app);
    const c = await other.owner.post('/api/v1/customers', { businessName: 'O', contactPerson: 'X', phone: uniquePhone(), address: 'Y' });
    const otherPharmacy = await firstLogin(app, other.loginCode, c.body.firstLogin.phone, c.body.firstLogin.temporaryPassword);
    const r = await match(otherPharmacy, [{ barcode: '6221000000901', name: 'كريم مرطب للأطفال' }]);
    expect(r.body.rows[0]).toMatchObject({ status: 'not_found', product: null });
    await otherPharmacy.post('/api/v1/shortage-lists/confirm', { choices: [{ name: 'x', productId: ids.cream }] }).expect(404);
  });

  it('a deactivated product is not offered', async () => {
    const id = await product('مزيل عرق نادر', 'Rare Deodorant', 3, '6221000000903');
    await keeper.post(`/api/v1/products/${id}/deactivate`).expect(200);
    const r = await match(pharmacyA, [{ barcode: '6221000000903', name: 'مزيل عرق نادر' }]);
    expect(r.body.rows[0].status).toBe('not_found');
  });

  it('takes at most 200 rows (C-93)', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ name: `صنف رقم ${i}`, quantity: 1 }));
    const ok = await match(pharmacyA, rows);
    expect(ok.status).toBe(200);
    expect(ok.body.rows).toHaveLength(200);
    await match(pharmacyA, [...rows, { name: 'one more' }]).expect(400);
  });
});
