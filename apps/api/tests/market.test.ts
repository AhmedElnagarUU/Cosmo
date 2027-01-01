import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { setup } from './helpers';
import { newWorld, steps, type World } from './world';

// What the first real wholesaler needs: old debts (C-112), the pharmacist discount (C-113), expired returns (C-114)

const { app, ownerDb } = setup();
let w: World;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
}, 60_000);
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + n * 86_400_000));

describe('old debts (C-112, ACC-14)', () => {
  const add = (body: object, id = w.customerId) => w.as.accountant.post(`/api/v1/customers/${id}/old-debt`, body);
  const statement = async (id = w.customerId) => (await w.as.accountant.get(`/api/v1/customers/${id}/statement`).expect(200)).body;

  it('counts once, can be paid in parts, and is never a sale', async () => {
    await add({ amount: '0', dueDate: day(30) }).expect(400);
    for (const dueDate of ['2026-13-45', '2027-02-31']) await add({ amount: '10', dueDate }).expect(400);
    const body = { amount: '5000.50', dueDate: day(30) };
    // Two taps at the same moment
    const [a, b] = await Promise.all([add(body), add(body)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(b.body).toEqual(a.body);
    await add({ ...body, amount: '1.00' }).expect(409);
    expect(await statement()).toMatchObject({ balance: '5000.50', overdue: '0.00', rows: [{ kind: 'old_debt', amount: '5000.50' }] });

    const invoiceId = a.body.oldDebt.invoiceId;
    const pay = (amount: string) => w.as.accountant.post('/api/v1/payments', { invoiceId, amount, method: 'cash', paidOn: day(0) });
    const paid = (await pay('2000.25').expect(201)).body;
    await pay('3000.26').expect(409);
    expect((await w.as.accountant.get(`/api/v1/invoices/${invoiceId}`).expect(200)).body).toMatchObject({ isOldDebt: true, orderId: null, orderNumber: null, remaining: '3000.25', status: 'partially_paid', lines: [] });
    // The pharmacy sees it too
    expect((await w.as.customer.get('/api/v1/my/statement').expect(200)).body.balance).toBe('3000.25');
    expect((await w.as.customer.get('/api/v1/invoices').expect(200)).body.items).toMatchObject([{ isOldDebt: true }]);

    for (const by of ['day', 'customer', 'product']) expect((await w.owner.get(`/api/v1/reports/sales?by=${by}`).expect(200)).body).toMatchObject({ rows: [], total: '0.00' });
    expect((await w.owner.get('/api/v1/dashboard').expect(200)).body.today).toMatchObject({ sales: '0.00', unpaid: '3000.25' });

    // A mistake: the payment is cancelled first, then the debt, with a reason
    const cancel = (reason?: string) => w.as.accountant.post(`/api/v1/customers/${w.customerId}/old-debt/cancel`, { reason });
    await cancel('Wrong').expect(409);
    await w.as.accountant.post(`/api/v1/payments/${paid.id}/cancel`, { reason: 'Wrong' }).expect(200);
    await cancel().expect(400);
    expect((await cancel('Wrong amount').expect(200)).body).toEqual({ oldDebt: null });
    await cancel('Again').expect(409);
    expect((await statement()).balance).toBe('0.00');
    const log = (await w.owner.get('/api/v1/activity?type=invoice').expect(200)).body.items as Array<{ action: string; by: string }>;
    expect(log.map((x) => x.action)).toEqual(expect.arrayContaining(['old_debt_added', 'old_debt_cancelled']));
    expect(log[0]!.by).toBe('accountant Tester');
  });

  it('a payment sent twice counts once (ACC-04), and a paid invoice has exactly 0.00 left', async () => {
    const c = await w.newCustomer('Two taps');
    const invoiceId = (await add({ amount: '1000', dueDate: day(-3) }, c.id).expect(200)).body.oldDebt.invoiceId;
    const pay = (key: string) => w.as.accountant.post('/api/v1/payments', { invoiceId, amount: '300', method: 'cash', paidOn: day(0) }).set('Idempotency-Key', key);
    const [a, b] = await Promise.all([pay('tap-0001'), pay('tap-0001')]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.body.id).toBe(a.body.id);
    const invoice = async () => (await w.as.accountant.get(`/api/v1/invoices/${invoiceId}`).expect(200)).body;
    expect((await invoice()).remaining).toBe('700.00');
    await pay('tap-0002').expect(201);
    expect((await invoice()).remaining).toBe('400.00');
    // Amounts that are not exact in floating point
    for (const [total, confirmed_paid, return_credit] of [['4218.64', '2696.83', '1521.81'], ['2132.72', '151.71', '1981.01']]) {
      await w.inDb((trx) => trx.updateTable('invoices').set({ total, confirmed_paid, return_credit, status: 'paid' }).where('id', '=', invoiceId).execute());
      expect(await invoice()).toMatchObject({ remaining: '0.00', overdue: false });
    }
  });

  it('can be late from the first day', async () => {
    const c = await w.newCustomer('Late pharmacy');
    await add({ amount: '100', dueDate: day(-3) }, c.id).expect(200);
    expect(await statement(c.id)).toMatchObject({ balance: '100.00', overdue: '100.00' });
    const late = (await w.as.accountant.get('/api/v1/invoices?overdue=1').expect(200)).body.items;
    expect(late).toMatchObject([{ daysLate: 3, isOldDebt: true }]);
  });
});

describe('the pharmacist discount (C-113, OWN-18)', () => {
  const create = (body: object) => w.as.stock_manager.post('/api/v1/products', { productType: 'medicine', nameAr: 'دواء', nameEn: 'Medicine', ...body });

  it('the backend calculates the selling price', async () => {
    const p = (await create({ medicine: { publicPrice: '35.50', discountPercent: '22' } }).expect(201)).body;
    const get = async () => (await w.owner.get(`/api/v1/products/${p.id}`).expect(200)).body;
    expect(await get()).toMatchObject({ sellingPrice: '27.69', medicine: { publicPrice: '35.50', discountPercent: '22.00' } });
    // Both, only half of it, or an impossible one
    await create({ sellingPrice: '1.00', medicine: { publicPrice: '35.50', discountPercent: '22' } }).expect(400);
    await create({ medicine: { discountPercent: '22' } }).expect(400);
    await create({ medicine: { publicPrice: '35.50' } }).expect(400);
    await create({ medicine: { publicPrice: '35.50', discountPercent: '0' } }).expect(400);
    await create({ medicine: { publicPrice: '35.50', discountPercent: '100' } }).expect(400);

    // The pharmacy sees the discount
    const row = (await w.as.customer.get('/api/v1/products?q=Medicine').expect(200)).body.items.find((x: { id: string }) => x.id === p.id);
    expect(row).toMatchObject({ sellingPrice: '27.69', publicPrice: '35.50', discountPercent: '22.00' });

    // Editing the details cannot move the price (C-64)
    const edit = (publicPrice: string | null) => w.as.stock_manager.patch(`/api/v1/products/${p.id}`, { nameAr: 'دواء', nameEn: 'Medicine', medicine: { publicPrice } });
    await edit('40.00').expect(409);
    await edit(null).expect(409);
    await edit('35.50').expect(200);

    // The owner writes the new public price, and the selling price follows
    const price = (body: object, by = w.owner) => by.patch(`/api/v1/products/${p.id}/price`, body);
    await price({ publicPrice: '40.00', discountPercent: '22' }, w.as.stock_manager).expect(403);
    await price({ publicPrice: '40.00' }).expect(400);
    await price({ publicPrice: '40.00', discountPercent: '22', sellingPrice: '1.00' }).expect(400);
    await price({ publicPrice: '40.00', discountPercent: '22' }).expect(200);
    expect(await get()).toMatchObject({ sellingPrice: '31.20', medicine: { publicPrice: '40.00', discountPercent: '22.00' } });
    // Only the cost: the discount stays
    await price({ costPrice: '25.00' }).expect(200);
    expect((await get()).medicine.discountPercent).toBe('22.00');
    // A price by hand ends the discount
    await price({ sellingPrice: '30.00' }).expect(200);
    expect(await get()).toMatchObject({ sellingPrice: '30.00', medicine: { publicPrice: '40.00', discountPercent: null } });
  });

  it('is only for medicines', async () => {
    await w.owner.patch(`/api/v1/products/${await w.product('Cream')}/price`, { publicPrice: '40.00', discountPercent: '22' }).expect(409);
  });
});

describe('expired returns (C-114, STK-23)', () => {
  it('must be collected within 15 days', async () => {
    const s = steps(w);
    const d = await s.delivered(await w.product('Old'), 5);
    const start = async (reason: string) => (await w.as.sales.post('/api/v1/returns', { orderId: d.orderId, reason, lines: [{ orderLineId: d.lineId, quantity: 1 }] }).expect(201)).body;
    const soon = async () => ((await w.as.stock_manager.get('/api/v1/returns?collectSoon=1').expect(200)).body.items as Array<{ id: string }>).map((x) => x.id);
    expect((await start('damaged')).collectBy).toBeNull();
    const r = await start('expired');
    expect(r.collectBy).toBe(day(15));
    // The pharmacy does not see the date
    expect((await w.as.customer.get(`/api/v1/returns/${r.id}`).expect(200)).body).not.toHaveProperty('collectBy');
    expect(await soon()).toEqual([]);
    const older = (days: number) => w.inDb((trx) => sql`update customer_returns set created_at = now() - ${days} * interval '1 day' where id = ${r.id}`.execute(trx));
    await older(9);
    expect(await soon()).toEqual([]);
    await older(10);
    expect(await soon()).toEqual([r.id]);
    await older(20);
    expect(await soon()).toEqual([r.id]);
    // The goods are here: nothing waits
    await w.as.stock_manager.post(`/api/v1/returns/${r.id}/check`, { lines: r.lines.map((l: { id: string }) => ({ lineId: l.id, condition: 'damaged' })) }).expect(200);
    expect(await soon()).toEqual([]);
  });
});
