import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firstLogin, setup, uniquePhone, type Client } from './helpers';
import { newWorld, type World } from './world';

// Supplier invoices: paid and left, late, old debts, and the log (C-117 to C-119, A-40)

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: World;
let other: World;
let keeper: Client; // Suppliers, not Money
let accountant: Client; // Money, not Suppliers
let onlySuppliers: Client;
let product: string;

beforeAll(async () => {
  [w, other] = [await newWorld(ownerDb, app), await newWorld(ownerDb, app)];
  keeper = w.as.stock_manager;
  accountant = w.as.accountant;
  const phone = uniquePhone();
  const made = (await w.owner.post('/api/v1/employees', { name: 'Gamal Samir', phone, boxes: ['suppliers'] }).expect(201)).body;
  onlySuppliers = await firstLogin(app, w.loginCode, phone, made.temporaryPassword);
  product = await w.product('Cream', { stock: 0 });
});

const supplier = async () => (await keeper.post('/api/v1/suppliers', { name: `S ${randomUUID()}` }).expect(201)).body.id as string;

// A draft of `total` pounds
async function draft(supplierId: string, total: number, fields: object = {}, by: Client = keeper) {
  const id = (await by.post('/api/v1/receipts', { supplierId }).expect(201)).body.id as string;
  await by.patch(`/api/v1/receipts/${id}`, { lines: [{ productId: product, quantity: total, costPrice: '1.00' }], ...fields }).expect(200);
  return id;
}
const confirm = (id: string, paid?: string, by: Client = keeper) => by.post(`/api/v1/receipts/${id}/confirm`, paid ? { paid: { amount: paid, method: 'cash' } } : {});
async function invoice(supplierId: string, total: number, fields: object = {}, paid?: string) {
  const id = await draft(supplierId, total, fields);
  await confirm(id, paid).expect(200);
  return id;
}
const receipt = async (id: string) => (await accountant.get(`/api/v1/receipts/${id}`).expect(200)).body;
const supplierOf = async (id: string) => (await accountant.get(`/api/v1/suppliers/${id}`).expect(200)).body;
const pay = (supplierId: string, amount: string, receiptId?: string, key?: string, by: Client = accountant) => {
  const t = by.post('/api/v1/supplier-payments', { supplierId, receiptId, amount, method: 'cash', paidOn: '2026-01-01' });
  return key ? t.set('Idempotency-Key', key) : t;
};
const paidAndLeft = async (...ids: string[]) => Promise.all(ids.map(async (id) => { const r = await receipt(id); return [r.paid, r.left, r.payState]; }));

// What is left on the invoices, minus the money that no invoice has used, is what we owe (C-117)
async function matchesBalance(supplierId: string) {
  const s = await supplierOf(supplierId);
  const cents = (v: string) => Math.round(Number(v) * 100);
  const confirmed = s.receipts.filter((r: { status: string }) => r.status === 'confirmed');
  const sum = (k: string) => confirmed.reduce((a: number, r: Record<string, string>) => a + cents(r[k]!), 0);
  const unused = cents(s.paid) + cents(s.returns) - sum('paid');
  expect(unused).toBeGreaterThanOrEqual(0);
  expect(sum('left') - unused).toBe(cents(s.balance));
}

describe('paid while saving the invoice (A-40)', () => {
  it('all, part, nothing, and never more than the total', async () => {
    const s = await supplier();
    const all = await invoice(s, 100, {}, '100.00');
    const part = await invoice(s, 100, {}, '30.00');
    const nothing = await invoice(s, 100);
    expect(await paidAndLeft(all, part, nothing)).toEqual([['100.00', '0.00', 'paid'], ['30.00', '70.00', 'partly_paid'], ['0.00', '100.00', 'unpaid']]);
    expect((await receipt(part)).payments).toMatchObject([{ amount: '30.00', method: 'cash', by: 'stock_manager Tester' }]);

    const more = await draft(s, 50);
    expect((await confirm(more, '50.01').expect(409)).body.error.details.field).toBe('paid.amount');
    await confirm(more, '0').expect(400);
    expect((await receipt(more)).status).toBe('draft');
    await matchesBalance(s);
  });

  it('confirming twice, also at the same moment, saves one payment', async () => {
    const s = await supplier();
    const id = await draft(s, 40);
    const both = await Promise.all([confirm(id, '40.00'), confirm(id, '40.00')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await confirm(id, '40.00').expect(409);
    expect((await supplierOf(s)).payments).toHaveLength(1);
  });

  it('a person with only "Suppliers" saves a paid invoice, but records no later payment or old debt', async () => {
    const s = await supplier();
    const id = await draft(s, 20, {}, onlySuppliers);
    await confirm(id, '5.00', onlySuppliers).expect(200);
    await pay(s, '1.00', id, undefined, onlySuppliers).expect(403);
    await onlySuppliers.post(`/api/v1/suppliers/${s}/old-debt`, { amount: '1.00' }).expect(403);
    await onlySuppliers.post(`/api/v1/suppliers/${s}/old-debt/cancel`, { reason: 'x' }).expect(403);
    // Money alone does not save invoices
    const next = await draft(s, 20);
    await confirm(next, '5.00', accountant).expect(403);
  });
});

describe('which invoice the money counts on (C-117)', () => {
  it('its own invoice first, then the old debt, then the oldest; returns and cancelled payments too', async () => {
    const s = await supplier();
    // Saved in the opposite order of their dates
    const newer = await invoice(s, 100, { supplierInvoiceDate: '2026-03-01' });
    const older = await invoice(s, 100, { supplierInvoiceDate: '2026-02-01' });
    await accountant.post(`/api/v1/suppliers/${s}/old-debt`, { amount: '50.00' }).expect(200);
    const debt = (await supplierOf(s)).oldDebt.receiptId as string;

    await pay(s, '30.00', newer).expect(201);
    const general = (await pay(s, '80.00').expect(201)).body.id;
    expect(await paidAndLeft(debt, older, newer)).toEqual([['50.00', '0.00', 'paid'], ['30.00', '70.00', 'partly_paid'], ['30.00', '70.00', 'partly_paid']]);
    await matchesBalance(s);

    // Goods back to the supplier fill the oldest invoice too
    const batch = (await keeper.get(`/api/v1/products/${product}/batches`).expect(200)).body.items[0];
    await keeper.post('/api/v1/supplier-returns', { supplierId: s, reason: 'damaged', lines: [{ productId: product, batchId: batch.id, stockState: 'sellable', quantity: 80 }] }).expect(201);
    expect(await paidAndLeft(older, newer)).toEqual([['100.00', '0.00', 'paid'], ['40.00', '60.00', 'partly_paid']]);
    await matchesBalance(s);

    await accountant.post(`/api/v1/supplier-payments/${general}/cancel`, { reason: 'Wrong' }).expect(200);
    expect(await paidAndLeft(debt, older, newer)).toEqual([['50.00', '0.00', 'paid'], ['30.00', '70.00', 'partly_paid'], ['30.00', '70.00', 'partly_paid']]);
    await matchesBalance(s);

    // More than what is owed stays unused, and the sum still matches
    await pay(s, '1000.00').expect(201);
    expect((await paidAndLeft(debt, older, newer)).map((x) => x[2])).toEqual(['paid', 'paid', 'paid']);
    await matchesBalance(s);
  });

  it('one invoice is not paid more than what is left on it, also with two payments at once', async () => {
    const s = await supplier();
    const id = await invoice(s, 100);
    const over = await pay(s, '100.01', id).expect(409);
    expect(over.body.error.details.left).toBe('100.00');
    const both = await Promise.all([pay(s, '60.00', id), pay(s, '60.00', id)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await paidAndLeft(id)).toEqual([['60.00', '40.00', 'partly_paid']]);

    // Not for another supplier, and not for a draft
    await pay(await supplier(), '1.00', id).expect(409);
    await pay(s, '1.00', await draft(s, 5)).expect(409);
    await pay(s, '1.00', randomUUID()).expect(404);
  });

  it('the same key is the same payment', async () => {
    const s = await supplier();
    const id = await invoice(s, 100);
    const key = randomUUID();
    const [a, b] = await Promise.all([pay(s, '100.00', id, key), pay(s, '100.00', id, key)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.id).toBe(b.body.id);
    expect((await pay(s, '100.00', id, key).expect(201)).body.id).toBe(a.body.id);
    expect((await supplierOf(s)).payments).toHaveLength(1);
  });
});

describe('the number of the supplier invoice (C-118)', () => {
  it('is refused the second time, whatever the case, spaces, or digits', async () => {
    const s = await supplier();
    await invoice(s, 10, { supplierInvoiceNumber: 'AB 120' });
    for (const same of ['ab120', 'a B 1 2 0', 'Ab ١٢٠']) {
      const r = await confirm(await draft(s, 10, { supplierInvoiceNumber: same })).expect(409);
      expect(r.body.error.details.field).toBe('supplierInvoiceNumber');
    }
    // Another supplier has their own numbers, and no number says nothing
    await invoice(await supplier(), 10, { supplierInvoiceNumber: 'AB 120' });
    await invoice(s, 10);
    await invoice(s, 10);
  });

  it('two drafts with one number, confirmed at the same moment, give one invoice', async () => {
    const s = await supplier();
    const [a, b] = [await draft(s, 10, { supplierInvoiceNumber: 'X1' }), await draft(s, 10, { supplierInvoiceNumber: 'x1' })];
    const both = await Promise.all([confirm(a), confirm(b)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe('the last day to pay (C-118)', () => {
  it('is a real date, not before the invoice', async () => {
    const id = await draft(await supplier(), 10);
    await keeper.patch(`/api/v1/receipts/${id}`, { dueDate: '2026-02-30' }).expect(400);
    await keeper.patch(`/api/v1/receipts/${id}`, { supplierInvoiceDate: '2026-03-10' }).expect(200);
    await keeper.patch(`/api/v1/receipts/${id}`, { dueDate: '2026-03-09' }).expect(409);
    expect((await keeper.patch(`/api/v1/receipts/${id}`, { dueDate: '2026-03-10' }).expect(200)).body.dueDate).toBe('2026-03-10');
    await keeper.patch(`/api/v1/receipts/${id}`, { supplierInvoiceDate: '2026-03-11' }).expect(409);
  });

  it('after it, an unpaid invoice is late, and the home page counts what the list shows', async () => {
    const s = await supplier();
    const late = await invoice(s, 10, { dueDate: '2020-01-01' });
    await invoice(s, 10, { dueDate: '2020-01-01' }, '10.00');
    await invoice(s, 10, { dueDate: '2090-01-01' });
    const list = async (query: string) => (await accountant.get(`/api/v1/receipts?limit=100&${query}`).expect(200)).body.items as Array<{ id: string; late: boolean }>;
    expect((await list(`pay=late&supplierId=${s}`)).map((x) => x.id)).toEqual([late]);
    expect(await list(`pay=open&supplierId=${s}`)).toHaveLength(2);
    expect(await list(`pay=paid&supplierId=${s}`)).toHaveLength(1);
    expect(await list(`pay=unpaid&supplierId=${s}`)).toHaveLength(2);
    expect((await receipt(late)).late).toBe(true);

    const line = async (c: Client) => (await c.get('/api/v1/dashboard').expect(200)).body.todo.find((l: { key: string }) => l.key === 'lateSupplierInvoices');
    expect((await line(accountant))!.count).toBe((await list('pay=late')).length);
    expect(await line(keeper)).toBeUndefined();
  });
});

describe('the old debt to a supplier (C-119)', () => {
  it('is written once, changes no stock, and is cancelled only without payments', async () => {
    const s = await supplier();
    const stock = () => sql<{ n: string }>`select count(*)::text as n from stock_movements where wholesaler_id = ${w.wholesalerId}`.execute(ownerDb).then((r) => r.rows[0]!.n);
    const moves = await stock();
    const add = (amount: string, dueDate?: string) => accountant.post(`/api/v1/suppliers/${s}/old-debt`, { amount, dueDate });
    const both = await Promise.all([add('500.00', '2020-01-01'), add('500.00', '2020-01-01')]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    await add('600.00', '2020-01-01').expect(409);
    await add('500.00').expect(409);
    let v = await supplierOf(s);
    expect(v).toMatchObject({ balance: '500.00', oldDebt: { amount: '500.00', left: '500.00', late: true } });
    expect(v.receipts).toHaveLength(1);
    const debt = v.oldDebt.receiptId as string;
    expect(await receipt(debt)).toMatchObject({ isOldDebt: true, lines: [], receiptNumber: expect.stringMatching(/^OLDS-/) });

    const payment = (await pay(s, '100.00', debt).expect(201)).body.id;
    await accountant.post(`/api/v1/suppliers/${s}/old-debt/cancel`, { reason: 'Wrong' }).expect(409);
    await accountant.post(`/api/v1/supplier-payments/${payment}/cancel`, { reason: 'Wrong' }).expect(200);
    await accountant.post(`/api/v1/suppliers/${s}/old-debt/cancel`, {}).expect(400);
    await accountant.post(`/api/v1/suppliers/${s}/old-debt/cancel`, { reason: 'Wrong' }).expect(200);
    v = await supplierOf(s);
    expect(v).toMatchObject({ balance: '0.00', oldDebt: null, receipts: [] });
    expect((await accountant.get(`/api/v1/receipts?supplierId=${s}`).expect(200)).body.items).toEqual([]);
    expect((await receipt(debt)).status).toBe('cancelled');
    await pay(s, '1.00', debt).expect(409);
    await add('450.00').expect(200);
    expect((await supplierOf(s)).balance).toBe('450.00');
    expect(await stock()).toBe(moves);
  });
});

describe('another wholesaler and the log', () => {
  it('another wholesaler sees and changes nothing', async () => {
    const s = await supplier();
    const id = await invoice(s, 10);
    const b = other.owner;
    await b.get(`/api/v1/receipts/${id}`).expect(404);
    await b.get(`/api/v1/suppliers/${s}`).expect(404);
    await b.post(`/api/v1/suppliers/${s}/old-debt`, { amount: '1.00' }).expect(404);
    await pay(s, '1.00', id, undefined, b).expect(404);
    expect((await b.get(`/api/v1/receipts?supplierId=${s}`).expect(200)).body.items).toEqual([]);
  });

  it('every step carries the name of the person (C-30)', async () => {
    const s = await supplier();
    await invoice(s, 10, { supplierInvoiceNumber: 'LOG-1' }, '4.00');
    await accountant.post(`/api/v1/suppliers/${s}/old-debt`, { amount: '9.00' }).expect(200);
    await accountant.post(`/api/v1/suppliers/${s}/old-debt/cancel`, { reason: 'Twice' }).expect(200);
    const p = (await pay(s, '1.00').expect(201)).body.id;
    await accountant.post(`/api/v1/supplier-payments/${p}/cancel`, { reason: 'Wrong' }).expect(200);

    const items = (await w.owner.get('/api/v1/activity?limit=100').expect(200)).body.items as Array<{ action: string; by: string; details: Record<string, unknown>; reason: string | null; important: boolean }>;
    const last = (action: string) => items.find((x) => x.action === action)!;
    expect(last('supplier_created').by).toBe('stock_manager Tester');
    expect(last('receipt_confirmed')).toMatchObject({ by: 'stock_manager Tester', details: { invoiceNumber: 'LOG-1', total: '10.00', paid: '4.00' } });
    expect(items.filter((x) => x.action === 'supplier_payment_recorded' && x.details.amount === '4.00').map((x) => x.by)).toContain('stock_manager Tester');
    expect(last('supplier_old_debt_added')).toMatchObject({ by: 'accountant Tester', details: { amount: '9.00' } });
    expect(last('supplier_old_debt_cancelled')).toMatchObject({ by: 'accountant Tester', reason: 'Twice', important: true });
    expect(last('supplier_payment_cancelled')).toMatchObject({ by: 'accountant Tester', reason: 'Wrong', important: true });
  });
});

describe("the supplier's discount on a medicine (C-120)", () => {
  it('gives the cost, the total, and the cost of the product. Only the backend calculates it', async () => {
    const made = (await w.owner.post('/api/v1/products', { productType: 'medicine', nameAr: 'دواء الخصم', nameEn: 'Discount medicine', sellingPrice: '80', trackBatches: false, medicine: { publicPrice: '100' } }).expect(201)).body.id;
    const id = (await keeper.post('/api/v1/receipts', { supplierId: await supplier() }).expect(201)).body.id;
    const save = (line: object, productId = made) => keeper.patch(`/api/v1/receipts/${id}`, { lines: [{ productId, quantity: 3, ...line }] });

    for (const line of [{}, { publicPrice: '33.35' }, { discountPercent: '25' }, { publicPrice: '33.35', discountPercent: '100' }, { publicPrice: '33.35', discountPercent: '-1' }]) await save(line).expect(400);
    // A cosmetic has no public price
    await save({ publicPrice: '33.35', discountPercent: '25' }, product).expect(409);

    // No discount at all is possible
    expect((await save({ publicPrice: '33.35', discountPercent: '0' }).expect(200)).body).toMatchObject({ totalAmount: '100.05', lines: [{ costPrice: '33.35', discountPercent: '0.00' }] });
    // 33.35 less 25% is 25.0125. A cost sent by the client counts for nothing.
    const saved = (await save({ publicPrice: '33.35', discountPercent: '25', costPrice: '1.00' }).expect(200)).body;
    expect(saved).toMatchObject({ totalAmount: '75.03', lines: [{ costPrice: '25.01', publicPrice: '33.35', discountPercent: '25.00', lineTotal: '75.03' }] });
    await confirm(id).expect(200);

    // The public price of the product stays: only the owner changes it (C-64)
    expect((await w.owner.get(`/api/v1/products/${made}`).expect(200)).body).toMatchObject({ costPrice: '25.01', medicine: { publicPrice: '100.00' }, sellingPrice: '80.00' });

    // The cost can still be written by hand
    const other = (await keeper.post('/api/v1/receipts', { supplierId: await supplier() }).expect(201)).body.id;
    const byCost = (await keeper.patch(`/api/v1/receipts/${other}`, { lines: [{ productId: made, quantity: 1, costPrice: '20' }] }).expect(200)).body;
    expect(byCost.lines[0]).toMatchObject({ costPrice: '20.00', publicPrice: null, discountPercent: null });
  });
});

it('a scan finds exactly one product, also when its barcode is a part of another (STK-09)', async () => {
  const a = await w.product('Scan A', { stock: 0, barcode: '777001' });
  await w.product('Scan B', { stock: 0, barcode: '7770012' });
  const scan = async (code: string) => (await keeper.get(`/api/v1/products?barcode=${code}`).expect(200)).body.items.map((x: { id: string }) => x.id);
  expect(await scan('777001')).toEqual([a]);
  expect(await scan('77700')).toEqual([]);
  // Another wholesaler does not see it
  expect((await other.owner.get('/api/v1/products?barcode=777001').expect(200)).body.items).toEqual([]);
});
