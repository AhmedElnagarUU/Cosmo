import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JOBS, firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';

// Product import and export (docs/workflows/12-product-import-and-export.md)

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

type W = Awaited<ReturnType<typeof newWholesaler>>;
let w: W;
let stockManager: Client;
let sales: Client;

async function employee(role: string) {
  const phone = uniquePhone();
  const r = await w.owner.post('/api/v1/employees', { name: `${role} ${phone}`, phone, boxes: JOBS[role] });
  return firstLogin(app, w.loginCode, phone, r.body.temporaryPassword);
}

beforeAll(async () => {
  w = await newWholesaler(ownerDb, app);
  stockManager = await employee('stock_manager');
  sales = await employee('sales');
  await stockManager.post('/api/v1/brands', { nameAr: 'جي إس كيه', nameEn: 'GSK' });
  await stockManager.post('/api/v1/categories', { nameAr: 'مسكنات', nameEn: 'Pain relief', appliesTo: 'medicine' });
  await stockManager.post('/api/v1/dosage-forms', { nameAr: 'أقراص', nameEn: 'Tablets' });
});

const medicineRow = (overrides: Record<string, string> = {}) => ({
  productType: 'دواء',
  nameAr: 'بنادول ٥٠٠',
  nameEn: 'Panadol 500',
  barcode: '6221000000017',
  brand: 'جي إس كيه',
  category: 'Pain relief',
  unit: 'box',
  packSize: '24 tablets',
  costPrice: '40',
  sellingPrice: '52.5',
  activeIngredient: 'Paracetamol',
  strength: '500 mg',
  dosageForm: 'أقراص',
  storage: 'عادي',
  ...overrides,
});

const cosmeticRow = (overrides: Record<string, string> = {}) => ({
  productType: 'cosmetic',
  nameAr: 'شامبو',
  nameEn: 'Shampoo',
  brand: 'NewBrand',
  category: 'Hair care',
  unit: 'bottle',
  packSize: '200 ml',
  costPrice: '30',
  sellingPrice: '45',
  periodAfterOpening: '12 months',
  ...overrides,
});

const body = (rows: Array<Record<string, string>>, opts: Record<string, unknown> = {}) => ({
  fileName: 'products.xlsx',
  mode: 'add',
  createMissingLists: true,
  skipBadRows: false,
  rows: rows.map((values, i) => ({ row: i + 2, values })),
  ...opts,
});

async function productCount(c: Client) {
  return (await c.get('/api/v1/products?status=all').expect(200)).body.total as number;
}

describe('product import', () => {
  it('only the owner and the stock manager can import', async () => {
    await sales.post('/api/v1/products/import/preview', body([medicineRow()])).expect(403);
    await sales.get('/api/v1/products/export').expect(403);
  });

  it('preview checks every row and saves nothing', async () => {
    const before = await productCount(w.owner);
    const r = await stockManager.post('/api/v1/products/import/preview', body([medicineRow(), cosmeticRow()])).expect(200);
    expect(r.body.saved).toBe(false);
    expect(r.body.counts).toEqual({ added: 2, updated: 0, exists: 0, problems: 0 });
    expect(r.body.newLists).toEqual({ brands: ['NewBrand'], categories: ['Hair care'], dosageForms: [] });
    expect(await productCount(w.owner)).toBe(before);
    const brands = await stockManager.get('/api/v1/brands').expect(200);
    expect(brands.body.items.map((b: { nameEn: string }) => b.nameEn)).not.toContain('NewBrand');
  });

  it('reports bad rows and saves nothing until they are fixed or skipped', async () => {
    const before = await productCount(w.owner);
    const rows = [
      cosmeticRow({ nameEn: 'Conditioner', nameAr: 'بلسم' }),
      medicineRow({ barcode: '6221000000024', sellingPrice: 'free', storage: 'warm' }),
      cosmeticRow({ nameEn: 'Conditioner', nameAr: 'بلسم' }),
      { productType: 'food', nameEn: 'x' },
    ];
    const refused = await stockManager.post('/api/v1/products/import', body(rows)).expect(200);
    expect(refused.body.saved).toBe(false);
    expect(refused.body.counts).toEqual({ added: 1, updated: 0, exists: 0, problems: 3 });
    const fields = refused.body.problems.map((p: { row: number; field: string }) => `${p.row}:${p.field}`);
    expect(fields).toEqual(expect.arrayContaining(['3:sellingPrice', '3:storage', '4:nameEn', '5:productType']));
    expect(refused.body.problems[0].message.ar).toBeTruthy();
    expect(await productCount(w.owner)).toBe(before);

    const skipped = await stockManager.post('/api/v1/products/import', body(rows, { skipBadRows: true })).expect(200);
    expect(skipped.body.saved).toBe(true);
    expect(skipped.body.counts.added).toBe(1);
    expect(await productCount(w.owner)).toBe(before + 1);
  });

  it('adds products the same way as the form, and logs one entry', async () => {
    const r = await stockManager.post('/api/v1/products/import', body([medicineRow(), cosmeticRow()])).expect(200);
    expect(r.body.saved).toBe(true);
    expect(r.body.counts.added).toBe(2);
    const id = r.body.rows[0].productId;
    const p = await w.owner.get(`/api/v1/products/${id}`).expect(200);
    expect(p.body).toMatchObject({
      productType: 'medicine',
      nameEn: 'Panadol 500',
      barcode: '6221000000017',
      brand: { nameEn: 'GSK' },
      sellingPrice: '52.50',
      costPrice: '40.00',
      trackBatches: true,
      medicine: { activeIngredient: 'Paracetamol', storage: 'room', dosageForm: { nameEn: 'Tablets' } },
      stock: { onHand: 0 },
    });
    const shampoo = await w.owner.get(`/api/v1/products/${r.body.rows[1].productId}`).expect(200);
    expect(shampoo.body.trackBatches).toBe(true);
    expect(shampoo.body.cosmetic.periodAfterOpeningMonths).toBe(12);

    const log = await w.owner.get('/api/v1/activity?limit=50').expect(200);
    const actions = (log.body.items as Array<{ action: string }>).map((x) => x.action);
    expect(actions).toContain('products_imported');
  });

  it('"add new only" skips products already in Cosmo', async () => {
    const r = await stockManager.post('/api/v1/products/import', body([medicineRow(), cosmeticRow({ nameEn: 'SHAMPOO' })])).expect(200);
    expect(r.body.counts).toEqual({ added: 0, updated: 0, exists: 2, problems: 0 });
  });

  it('update mode changes products; only the owner changes prices', async () => {
    const update = [medicineRow({ nameAr: '', strength: '650 mg', sellingPrice: '60' })];
    const bySm = await stockManager.post('/api/v1/products/import', body(update, { mode: 'update' })).expect(200);
    expect(bySm.body.counts.updated).toBe(1);
    expect(bySm.body.notices).toHaveLength(1);
    const id = bySm.body.rows[0].productId;
    let p = await w.owner.get(`/api/v1/products/${id}`).expect(200);
    expect(p.body.medicine.strength).toBe('650 mg');
    expect(p.body.nameAr).toBe('بنادول ٥٠٠');
    expect(p.body.sellingPrice).toBe('52.50');

    const byOwner = await w.owner.post('/api/v1/products/import', body(update, { mode: 'update' })).expect(200);
    expect(byOwner.body.notices).toHaveLength(0);
    p = await w.owner.get(`/api/v1/products/${id}`).expect(200);
    expect(p.body.sellingPrice).toBe('60.00');
    const history = await w.owner.get(`/api/v1/products/${id}/price-history`).expect(200);
    expect(JSON.stringify(history.body)).toContain('60.00');

    const typeChange = await w.owner.post('/api/v1/products/import', body([medicineRow({ productType: 'cosmetic' })], { mode: 'update' })).expect(200);
    expect(typeChange.body.problems[0].field).toBe('productType');
  });

  it('a new public price moves the price of a product with a discount, only for the owner (C-113)', async () => {
    const barcode = '6221000000994';
    const p = (await stockManager.post('/api/v1/products', { productType: 'medicine', nameAr: 'بخصم', nameEn: 'Discounted', barcode, medicine: { publicPrice: '100.00', discountPercent: '20' } }).expect(201)).body;
    const get = async () => (await w.owner.get(`/api/v1/products/${p.id}`).expect(200)).body;
    const send = async (by: Client, row: Record<string, string>) =>
      (await by.post('/api/v1/products/import', body([{ productType: 'medicine', nameEn: 'Discounted', barcode, ...row }], { mode: 'update' })).expect(200)).body;
    expect((await send(stockManager, { publicPrice: '150' })).notices).toHaveLength(1);
    expect((await get()).sellingPrice).toBe('80.00');
    // The exported file still has the old selling price: it does not end the discount
    expect((await send(w.owner, { publicPrice: '150', sellingPrice: '80' })).notices).toHaveLength(0);
    expect(await get()).toMatchObject({ sellingPrice: '120.00', medicine: { publicPrice: '150.00', discountPercent: '20.00' } });
    // The right selling price for the new public price does not end it either
    await send(w.owner, { publicPrice: '200', sellingPrice: '160' });
    expect(await get()).toMatchObject({ sellingPrice: '160.00', medicine: { publicPrice: '200.00', discountPercent: '20.00' } });
    await send(w.owner, { sellingPrice: '110' });
    expect(await get()).toMatchObject({ sellingPrice: '110.00', medicine: { discountPercent: null } });
  });

  it('a sheet of names and prices is enough (C-66)', async () => {
    const least = { nameAr: 'فيتامين', nameEn: 'Vitamin', sellingPrice: '30' };
    // The type is never guessed
    const noType = await stockManager.post('/api/v1/products/import', body([least])).expect(200);
    expect(noType.body.problems).toEqual([expect.objectContaining({ row: 2, field: 'productType' })]);
    const r = await stockManager.post('/api/v1/products/import', body([least], { defaultType: 'medicine' })).expect(200);
    expect(r.body).toMatchObject({ saved: true, counts: { added: 1 } });
    const id = r.body.rows[0].productId;
    const p = (await w.owner.get(`/api/v1/products/${id}`)).body;
    expect(p).toMatchObject({ productType: 'medicine', costPrice: null, brand: null, packSize: null, trackBatches: true, medicine: { storage: null } });

    // Found again by its name, also when the new sheet knows the pack size
    const again = await w.owner.post('/api/v1/products/import', body([{ ...least, packSize: '20', sellingPrice: '31', costPrice: '25' }], { mode: 'update', defaultType: 'cosmetic' })).expect(200);
    expect(again.body.rows).toEqual([{ row: 2, status: 'updated', productId: id }]);
    expect((await w.owner.get(`/api/v1/products/${id}`)).body).toMatchObject({ productType: 'medicine', packSize: '20', sellingPrice: '31.00', costPrice: '25.00' });

    // Another pack size is another product. Then the name alone is not clear any more.
    const two = await stockManager.post('/api/v1/products/import', body([{ ...least, packSize: '60' }], { defaultType: 'medicine' })).expect(200);
    expect(two.body.counts.added).toBe(1);
    const unclear = await stockManager.post('/api/v1/products/import', body([least], { mode: 'update', defaultType: 'medicine' })).expect(200);
    expect(unclear.body.problems[0].field).toBe('barcode');

    // The same new product twice in one file, once without its pack size
    const twice = await stockManager.post('/api/v1/products/import/preview', body([{ ...least, nameEn: 'Zinc' }, { ...least, nameEn: 'zinc', packSize: '10' }], { defaultType: 'medicine' })).expect(200);
    expect(twice.body.counts).toMatchObject({ added: 1, problems: 1 });
  });

  it('refuses unknown lists when creating them is off', async () => {
    const r = await stockManager
      .post('/api/v1/products/import/preview', body([cosmeticRow({ nameEn: 'Soap', brand: 'Unknown Co' })], { createMissingLists: false }))
      .expect(200);
    expect(r.body.problems).toEqual([expect.objectContaining({ row: 2, field: 'brand' })]);
  });

  it('export gives the template columns and imports back with no change', async () => {
    const exp = await stockManager.get('/api/v1/products/export?status=all').expect(200);
    expect(Object.keys(exp.body.rows[0]).slice(0, 3)).toEqual(['productType', 'nameAr', 'nameEn']);
    const panadol = exp.body.rows.find((r: { nameEn: string }) => r.nameEn === 'Panadol 500');
    expect(panadol).toMatchObject({ productType: 'medicine', brand: 'GSK', storage: 'room', strength: '650 mg', trackBatches: 'yes' });

    const back = await w.owner.post('/api/v1/products/import', body(exp.body.rows, { mode: 'update' })).expect(200);
    expect(back.body.counts.problems).toBe(0);
    expect(back.body.counts.updated).toBe(exp.body.rows.length);
    const again = await stockManager.get('/api/v1/products/export?status=all').expect(200);
    expect(again.body.rows).toEqual(exp.body.rows);
  });

  it('never sees another wholesaler’s products', async () => {
    const other = await newWholesaler(ownerDb, app);
    const exp = await other.owner.get('/api/v1/products/export').expect(200);
    expect(exp.body.rows).toEqual([]);
    const r = await other.owner.post('/api/v1/products/import/preview', body([medicineRow()], { mode: 'update' })).expect(200);
    expect(r.body.counts.added).toBe(1);
  });

  it('accepts a large file and refuses too many rows', async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => cosmeticRow({ nameEn: `Item ${i}`, barcode: `9${String(i).padStart(12, '0')}` }));
    const r = await stockManager.post('/api/v1/products/import/preview', body(rows)).expect(200);
    expect(r.body.counts.added).toBe(2000);
    await stockManager.post('/api/v1/products/import/preview', body([...rows, cosmeticRow()])).expect(400);
  }, 60_000);
});
