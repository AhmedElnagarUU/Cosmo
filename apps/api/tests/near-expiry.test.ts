import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { newWorld, type World } from './world';

const { db, ownerDb, app } = setup();
let w: World;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
});
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const SOON = inDays(40);

// A product with the normal batches of 2090 and 2091, and one that expires soon
async function soonProduct(name: string, soonQty: number) {
  const id = await w.product(name, { batches: true });
  await w.as.owner.post('/api/v1/stock/adjustments', { productId: id, reason: 'Opening', newBatch: { batchNumber: 'SOON', expiryDate: SOON }, countedQuantity: soonQty }).expect(201);
  return id;
}
const inList = async (id: string, who: 'customer' | 'sales' = 'customer') =>
  (await w.as[who].get('/api/v1/products?limit=100').expect(200)).body.items.find((p: { id: string }) => p.id === id);
const inCart = async (productId: string) =>
  (await w.as.customer.post('/api/v1/orders/preview', { paymentChoice: 'on_arrival', lines: [{ productId, quantity: 1 }] }).expect(200)).body.lines[0];

describe('the nearest expiry date before ordering (C-122)', () => {
  it('is shown in the catalog and the cart, without a quantity', async () => {
    const id = await soonProduct('Soon', 5);
    for (const who of ['customer', 'sales'] as const) expect((await inList(id, who)).nearestExpiry).toBe(SOON);
    expect(await inCart(id)).toMatchObject({ nearestExpiry: SOON, thumbUrl: null });
    expect((await w.as.customer.get(`/api/v1/products/${id}`).expect(200)).body.nearestExpiry).toBe(SOON);
    expect((await inList(id)).stock).toBeUndefined();
  });

  it('is empty when nothing expires soon, or the product has no batches', async () => {
    for (const id of [await w.product('Later', { batches: true }), await w.product('No batches')]) {
      expect((await inList(id)).nearestExpiry).toBeNull();
      expect((await inCart(id)).nearestExpiry).toBeNull();
    }
  });

  it('is empty once those units are in the box of another order', async () => {
    const id = await soonProduct('Taken', 2);
    const order = (await w.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId: id, quantity: 2 }] }).expect(201)).body;
    // Only ordered: the box is not filled yet
    expect((await inList(id)).nearestExpiry).toBe(SOON);
    await w.as.stock_manager.post(`/api/v1/orders/${order.id}/accept`, { prepare: true }).expect(200);
    const view = (await w.as.stock_manager.get(`/api/v1/orders/${order.id}/preparation`).expect(200)).body;
    await w.as.stock_manager.put(`/api/v1/orders/${order.id}/lines/${view.lines[0].orderLineId}/picks`, { picks: view.lines[0].recommended }).expect(200);
    await w.as.stock_manager.post(`/api/v1/orders/${order.id}/confirm-preparation`, {}).expect(200);
    expect((await inList(id)).nearestExpiry).toBeNull();
  });
});
