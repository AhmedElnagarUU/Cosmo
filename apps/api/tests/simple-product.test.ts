import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { newWorld, steps, type World } from './world';

// A product with only its two names and its selling price (C-66) goes through every step of the business.

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: World;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
});

const simple = async (nameEn: string, productType = 'medicine') =>
  (await w.as.stock_manager.post('/api/v1/products', { productType, nameAr: nameEn, nameEn, sellingPrice: '10.00' }).expect(201)).body.id as string;
const productOf = async (id: string) => (await w.as.owner.get(`/api/v1/products/${id}`).expect(200)).body;

describe('a product with names and a price only', () => {
  it('goes from a supplier receipt to a paid order and a closed trip', async () => {
    const id = await simple('Simple');
    const { as } = w;
    const supplierId = (await as.stock_manager.post('/api/v1/suppliers', { name: 'S' }).expect(201)).body.id;
    const receipt = (await as.stock_manager.post('/api/v1/receipts', { supplierId }).expect(201)).body.id;
    await as.stock_manager.patch(`/api/v1/receipts/${receipt}`, { lines: [{ productId: id, batchNumber: 'B1', expiryDate: '2090-01-31', quantity: 20, costPrice: '6.50' }] }).expect(200);
    await as.stock_manager.post(`/api/v1/receipts/${receipt}/confirm`).expect(200);
    // C-75: the receipt fills the cost that was not known
    expect((await productOf(id)).costPrice).toBe('6.50');
    const history = (await as.owner.get(`/api/v1/products/${id}/price-history`)).body.items;
    expect(history).toContainEqual(expect.objectContaining({ priceType: 'cost', oldPrice: null, newPrice: '6.50' }));

    const d = await steps(w).delivered(id, 4);
    const invoice = (await as.accountant.get('/api/v1/invoices')).body.items[0];
    expect(invoice.total).toBe('40.00');
    await as.delivery.post(`/api/v1/trip-stops/${d.stopId}/payments`, { method: 'cash', amount: '40.00' }).expect(201);
    const payment = (await as.accountant.get('/api/v1/payments?status=waiting')).body.items[0];
    // The trip waits for the check of the payment, and for nothing else (C-44)
    await as.accountant.post(`/api/v1/trips/${d.tripId}/cash-handover`, { cashReceived: '40.00' }).expect(200);
    expect((await as.owner.get(`/api/v1/trips/${d.tripId}`)).body.status).toBe('finished');
    await as.accountant.post(`/api/v1/payments/${payment.id}/confirm`).expect(200);
    expect((await as.owner.get(`/api/v1/trips/${d.tripId}`)).body.status).toBe('closed');
  });

  it('a cost that is not known is never counted as 0', async () => {
    const id = await simple('No cost');
    await w.as.stock_manager.post('/api/v1/stock/adjustments', { productId: id, newBatch: { batchNumber: 'X', expiryDate: '2090-01-31' }, countedQuantity: 5, reason: 'Opening' }).expect(201);
    const value = (await w.as.owner.get('/api/v1/reports/stock-value').expect(200)).body;
    expect(value.withoutCost).toBe(1);
    expect(value.items.at(-1)).toMatchObject({ id, costValue: null, sellingValue: '50.00' });

    // A return to the supplier needs a value
    const supplierId = (await w.as.stock_manager.get('/api/v1/suppliers')).body.items[0].id;
    const batchId = (await w.as.stock_manager.get(`/api/v1/products/${id}/batches`)).body.items[0].id;
    const send = () => w.as.stock_manager.post('/api/v1/supplier-returns', { supplierId, reason: 'damaged', lines: [{ productId: id, batchId, stockState: 'sellable', quantity: 1 }] });
    expect((await send().expect(409)).body.error.message).toContain('no cost price');
    expect((await productOf(id)).stock.onHand).toBe(5);
    await w.as.owner.patch(`/api/v1/products/${id}/price`, { costPrice: '3.00' }).expect(200);
    expect((await send().expect(201)).body).toMatchObject({ status: 'confirmed', totalValue: '3.00' });
  });
});
