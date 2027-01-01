import type { Express } from 'express';
import { BOXES, type Box } from '@cosmo/shared';
import { withTenant, type Db, type Trx } from '../src/core/db';
import { JOBS, ORIGIN, firstLogin, newWholesaler, uniquePhone, type App, type Client, type Job } from './helpers';

// Also for the browser tests
export { BOXES, type Box };

// One wholesaler with a person for every job, two customers, and a product.
// Use it in a new test file instead of writing the same start again.
export type Who = 'owner' | Job | 'customer';
export const EVERYONE: Who[] = ['owner', 'sales', 'stock_manager', 'delivery_manager', 'accountant', 'delivery', 'customer'];

export async function newWorld(ownerDb: Db, app: App) {
  const w = await newWholesaler(ownerDb, app);
  const as = { owner: w.owner } as Record<Who, Client>;
  const userIds = {} as Record<Who, string>;
  const phones = { owner: w.ownerPhone } as Record<Who, string>;
  for (const job of Object.keys(JOBS) as Job[]) {
    const phone = uniquePhone();
    const r = (await w.owner.post('/api/v1/employees', { name: `${job} Tester`, phone, boxes: JOBS[job] }).expect(201)).body;
    as[job] = await firstLogin(app, w.loginCode, phone, r.temporaryPassword);
    userIds[job] = r.employee.userId;
    phones[job] = phone;
  }
  const customer = async (businessName: string) => {
    const r = (await w.owner.post('/api/v1/customers', { businessName, contactPerson: 'X', phone: uniquePhone(), address: 'Street 1' }).expect(201)).body;
    return { id: r.customer.id as string, phone: r.firstLogin.phone as string, c: await firstLogin(app, w.loginCode, r.firstLogin.phone, r.firstLogin.temporaryPassword) };
  };
  const first = await customer('First pharmacy');
  as.customer = first.c;
  phones.customer = first.phone;

  const brandId = (await w.owner.post('/api/v1/brands', { nameAr: 'ب', nameEn: 'B' }).expect(201)).body.id as string;
  const categoryId = (await w.owner.post('/api/v1/categories', { nameAr: 'ف', nameEn: 'C' }).expect(201)).body.id as string;
  // A product with opening stock. With batches, the stock is split over two expiry dates.
  const product = async (name: string, opts: { stock?: number; batches?: boolean; price?: string; barcode?: string } = {}) => {
    const { stock = 100, batches = false, price = '10.00' } = opts;
    const id = (
      await w.owner
        .post('/api/v1/products', {
          productType: 'cosmetic', brandId, categoryId, unit: 'box', packSize: '1', costPrice: '7.00', sellingPrice: price, cosmetic: {}, nameAr: name, nameEn: name, trackBatches: batches, barcode: opts.barcode,
        })
        .expect(201)
    ).body.id as string;
    const half = Math.floor(stock / 2);
    const parts = batches
      ? [
          { newBatch: { batchNumber: 'B1', expiryDate: '2090-01-31' }, countedQuantity: half },
          { newBatch: { batchNumber: 'B2', expiryDate: '2091-01-31' }, countedQuantity: stock - half },
        ]
      : [{ countedQuantity: stock }];
    for (const p of parts) await w.owner.post('/api/v1/stock/adjustments', { productId: id, reason: 'Opening', ...p }).expect(201);
    return id;
  };

  // Changes rows directly, for a situation that takes days in real life. The owner of the tables is not an
  // administrator, here as on a server, so it also needs to say which wholesaler.
  const inDb = <T>(fn: (trx: Trx) => Promise<T>) => withTenant(ownerDb, w.wholesalerId, fn);

  return { ...w, inDb, as, userIds, phones, customerId: first.id, newCustomer: customer, product, brandId, categoryId };
}
export type World = Awaited<ReturnType<typeof newWorld>>;

export interface Route {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
}
interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
}

// Every request the server answers, read from the running app, so nobody has to keep a list.
// The platform panel has its own login and its own tests (platform.test.ts).
export function routesOf(app: Express): Route[] {
  const out: Route[] = [];
  const walk = (stack: Layer[]) => {
    for (const l of stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) out.push({ method: m.toUpperCase() as Route['method'], path: l.route.path });
      else if (l.handle.stack) walk(l.handle.stack);
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack);
  return out;
}

// The smallest PNG that opens: one pixel
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
export const send = (c: Client, r: Route, path: string, body: object = {}) => {
  const url = '/api/v1' + path;
  if (r.method === 'GET') return c.get(url);
  if (r.method === 'DELETE') return c.del(url);
  // A photo is sent as a file, not as JSON
  if (r.path.endsWith('/image')) return c.agent.put(url).set('Origin', ORIGIN).set('Accept-Language', 'en').attach('image', PHOTO, { filename: 'a.png', contentType: 'image/png' });
  return { POST: c.post, PATCH: c.patch, PUT: c.put }[r.method](url, body);
};

// The orders of a day, one step at a time. Each step answers with the changed document.
export function steps(w: World) {
  const { as } = w;
  const ok = async (t: ReturnType<Client['get']>, step: string) => {
    const r = await t;
    if (r.status >= 300) throw new Error(`${step}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const order = (productId: string, quantity: number, by: Client = as.customer) =>
    ok(by.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId, quantity }] }), 'order');
  const accept = (id: string) => ok(as.stock_manager.post(`/api/v1/orders/${id}/accept`), 'accept');
  const prepare = async (id: string) => {
    const v = await ok(as.stock_manager.post(`/api/v1/orders/${id}/start-preparing`), 'start preparing');
    for (const l of v.lines) await ok(as.stock_manager.put(`/api/v1/orders/${id}/lines/${l.orderLineId}/picks`, { picks: l.recommended }), 'picks');
    return ok(as.stock_manager.post(`/api/v1/orders/${id}/confirm-preparation`), 'confirm preparation');
  };
  const trip = (orderIds: string[]) => ok(as.delivery_manager.post('/api/v1/trips', { deliveryPersonId: w.userIds.delivery, orderIds }), 'trip');
  const start = (id: string) => ok(as.delivery.post(`/api/v1/trips/${id}/start`), 'start trip');
  const deliver = (stopId: string, body: object = {}) => ok(as.delivery.post(`/api/v1/trip-stops/${stopId}/deliver`, body), 'deliver');
  // From nothing to delivered, unpaid
  const delivered = async (productId: string, quantity: number, by?: Client) => {
    const o = await order(productId, quantity, by);
    await accept(o.id);
    await prepare(o.id);
    const t = await start((await trip([o.id])).id);
    await deliver(t.stops[0].id);
    return { orderId: o.id as string, lineId: t.stops[0].lines[0].id as string, tripId: t.id as string, stopId: t.stops[0].id as string };
  };
  return { ok, order, accept, prepare, trip, start, deliver, delivered };
}

// A wholesaler with at least one document of every kind
export async function busyWorld(ownerDb: Db, app: App) {
  const w = await newWorld(ownerDb, app);
  const s = steps(w);
  const { as } = w;
  const [a, b] = [await w.product('Alpha', { batches: true }), await w.product('Beta')];
  await as.owner.post('/api/v1/settings/closed-days', { closedOn: '2090-01-01' }).expect(201);
  await as.owner.post('/api/v1/dosage-forms', { nameAr: 'ش', nameEn: 'Form' }).expect(201);
  await as.owner.post('/api/v1/offers', { offerType: 'bonus', productId: a, buyQuantity: 10, freeQuantity: 1 }).expect(201);
  const supplierId = (await as.stock_manager.post('/api/v1/suppliers', { name: 'Supplier' }).expect(201)).body.id;
  const receipt = (await as.stock_manager.post('/api/v1/receipts', { supplierId }).expect(201)).body.id;
  await as.stock_manager.patch(`/api/v1/receipts/${receipt}`, { lines: [{ productId: b, quantity: 5, costPrice: '7.00' }] }).expect(200);
  await as.stock_manager.post(`/api/v1/receipts/${receipt}/confirm`).expect(200);
  await as.stock_manager.post('/api/v1/receipts', { supplierId }).expect(201);
  await as.accountant.post('/api/v1/supplier-payments', { supplierId, amount: '5.00', method: 'cash', paidOn: '2026-01-01' }).expect(201);
  const batch = (await as.stock_manager.get(`/api/v1/products/${b}/batches`)).body.items[0];
  await as.stock_manager.post('/api/v1/supplier-returns', { supplierId, reason: 'damaged', lines: [{ productId: b, batchId: batch.id, stockState: 'sellable', quantity: 1, unitCredit: '7.00' }] }).expect(201);

  const d = await s.delivered(a, 10);
  await as.delivery.post(`/api/v1/trip-stops/${d.stopId}/payments`, { method: 'cash', amount: '50.00' }).expect(201);
  await as.sales.post('/api/v1/returns', { orderId: d.orderId, reason: 'damaged', lines: [{ orderLineId: d.lineId, quantity: 1 }] }).expect(201);
  await s.order(b, 2);
  await s.accept((await s.order(b, 3)).id);
  const ready = await s.order(b, 1);
  await s.accept(ready.id);
  await as.stock_manager.post(`/api/v1/orders/${ready.id}/start-preparing`).expect(200);
  await as.stock_manager.post(`/api/v1/orders/${ready.id}/problems`, { reason: 'Damaged box' }).expect(200);
  await s.prepare(ready.id);
  await s.trip([ready.id]);
  return w;
}
