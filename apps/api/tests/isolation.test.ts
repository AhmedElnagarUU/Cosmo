import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { withTenant } from '../src/core/db';
import { setup } from './helpers';
import { busyWorld, routesOf, send, type Route, type World } from './world';

// Wholesalers never reach each other's data (C-52). Two busy wholesalers, and every request of the server
// with the other one's ids. A new request with an id is tested here without writing anything,
// except when it needs a new kind of document (IDS) or a body (BODY).

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

// Which table the id in a path belongs to
const IDS: Record<string, string> = {
  '/settings/closed-days': 'closed_days',
  '/employees': 'employees',
  '/customers': 'customers',
  '/categories': 'categories',
  '/brands': 'brands',
  '/dosage-forms': 'dosage_forms',
  '/products': 'products',
  '/offers': 'offers',
  '/suppliers': 'suppliers',
  '/receipts': 'receipts',
  '/supplier-returns': 'supplier_returns',
  '/supplier-payments': 'supplier_payments',
  '/orders': 'orders',
  '/trips': 'trips',
  '/trip-stops': 'trip_stops',
  '/invoices': 'invoices',
  '/payments': 'payments',
  '/returns': 'customer_returns',
  '/notifications': 'notifications',
};
type Ids = Record<string, string[]>;

// A body that passes validation, so the answer is about the id. {} where no body is needed.
const BODY: Record<string, (ids: Ids) => object> = {
  'PATCH /employees/:id': () => ({ name: 'Changed Name' }),
  'PATCH /customers/:id': () => ({ businessName: 'Changed' }),
  'PATCH /customers/:id/credit': () => ({ creditAllowed: true, creditDays: 30 }),
  'POST /customers/:id/old-debt': () => ({ amount: '5.00', dueDate: '2090-01-01' }),
  'POST /customers/:id/old-debt/cancel': () => ({ reason: 'No' }),
  'PATCH /categories/:id': () => ({ nameEn: 'Changed' }),
  'PATCH /brands/:id': () => ({ nameEn: 'Changed' }),
  'PATCH /dosage-forms/:id': () => ({ nameEn: 'Changed' }),
  'PATCH /products/:id': (i) => ({ nameAr: 'x', nameEn: 'x', brandId: i.brands![0], categoryId: i.categories![0], unit: 'box', packSize: '1' }),
  'PATCH /products/:id/price': () => ({ sellingPrice: '1.00' }),
  'PATCH /suppliers/:id': () => ({ name: 'Changed' }),
  'POST /suppliers/:id/old-debt': () => ({ amount: '5.00' }),
  'POST /suppliers/:id/old-debt/cancel': () => ({ reason: 'No' }),
  'PATCH /receipts/:id': () => ({ supplierInvoiceNumber: 'X' }),
  'POST /receipts/:id/read-invoice': () => ({ mediaType: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).toString('base64') }),
  'POST /supplier-payments/:id/cancel': () => ({ reason: 'No' }),
  'POST /orders/:id/reject': () => ({ reason: 'No' }),
  'POST /orders/:id/cancel': () => ({ reason: 'No' }),
  'POST /orders/:id/problems': () => ({ reason: 'No' }),
  'POST /orders/:id/problems/solve': (i) => ({ problemId: i.orders![0] }),
  'POST /orders/:id/answer': () => ({ answer: 'cancel' }),
  'PUT /orders/:id/lines/:lineId/picks': () => ({ picks: [] }),
  'POST /orders/:id/lines/:lineId/reduce': () => ({ newQuantity: 0, reason: 'damaged' }),
  'PATCH /trips/:id': (i) => ({ orderIds: [i.orders![0]] }),
  'PATCH /trips/:id/stop-order': (i) => ({ stopIds: [i.trip_stops![0]] }),
  'POST /trips/:id/cash-handover': () => ({ cashReceived: '1.00' }),
  'POST /trip-stops/:id/fail': () => ({ reason: 'not_available' }),
  'POST /trip-stops/:id/payments': () => ({ method: 'cash', amount: '1.00' }),
  'POST /payments/:id/reject': () => ({ reason: 'No' }),
  'POST /payments/:id/cancel': () => ({ reason: 'No' }),
  'POST /returns/:id/check': (i) => ({ lines: [{ lineId: i.customer_return_lines![0], condition: 'sellable' }] }),
  'POST /returns/:id/left-over': () => ({ choice: 'refund' }),
  'POST /returns/:id/refund': () => ({ amount: '1.00', method: 'cash', refundedOn: '2026-01-01' }),
};

const tenantTables = async () =>
  (await sql<{ t: string }>`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'wholesaler_id' order by 1`.execute(ownerDb)).rows.map((r) => r.t);

const idsOf = (w: World): Promise<Ids> =>
  withTenant(db, w.wholesalerId, async (trx) => {
    const out: Ids = {};
    for (const t of [...new Set(Object.values(IDS)), 'order_lines', 'customer_return_lines']) {
      out[t] = (await sql<{ id: string }>`select id from ${sql.table(t)} order by id`.execute(trx)).rows.map((r) => r.id);
    }
    return out;
  });
// Every row of a wholesaler in one short text per table
const fingerprint = (w: World) =>
  withTenant(db, w.wholesalerId, async (trx) => {
    const out: Record<string, string> = {};
    for (const t of await tenantTables()) {
      // Sessions note their last use, also when a request is refused
      if (t === 'sessions') continue;
      const r = await sql<{ h: string }>`select count(*) || ':' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as h from ${sql.table(t)} x where wholesaler_id = ${w.wholesalerId}`.execute(trx);
      out[t] = r.rows[0]!.h;
    }
    return out;
  });

const routes = routesOf(app);
const key = (r: Route) => `${r.method} ${r.path}`;
const withId = routes.filter((r) => r.path.includes(':id'));
const tableOf = (r: Route) => IDS[r.path.split('/:id')[0]!];

let a: World;
let b: World;
let idsA: Ids;
let idsB: Ids;
beforeAll(async () => {
  [a, b] = [await busyWorld(ownerDb, app), await busyWorld(ownerDb, app)];
  [idsA, idsB] = [await idsOf(a), await idsOf(b)];
});

describe('two wholesalers (C-52)', () => {
  it('the test has a document of every kind, and knows every kind of id', () => {
    expect(withId.filter((r) => !tableOf(r)).map(key)).toEqual([]);
    expect(Object.entries(idsA).filter(([, ids]) => !ids.length).map(([t]) => t)).toEqual([]);
  });

  it('no request opens or changes a document of another wholesaler', async () => {
    const before = await fingerprint(a);
    const wrong: string[] = [];
    for (const r of withId) {
      // The owner of B may do everything in B, except what only a customer does
      const who = r.path.endsWith('/answer') ? b.as.customer : b.as.owner;
      for (const id of idsA[tableOf(r)!]!) {
        const path = r.path.replace(':id', id).replace(':lineId', idsA.order_lines![0]!);
        const { status, body } = await send(who, r, path, BODY[key(r)]?.(idsB));
        // Two answers that are not "not found" and still show nothing: the empty history of a product,
        // and a notification marked as read (that nothing changes is checked below)
        const harmless = status === 200 && (r.path === '/notifications/:id/read' || (r.method === 'GET' && Array.isArray(body.items) && !body.items.length));
        if (status !== 404 && !harmless) {
          wrong.push(`${key(r)}: ${status}`);
          break;
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(await fingerprint(a)).toEqual(before);
  });

  it('no list shows anything of another wholesaler', async () => {
    const foreign = new Set(Object.values(idsA).flat());
    const wrong: string[] = [];
    let seen = 0;
    for (const r of routes.filter((x) => x.method === 'GET' && !x.path.includes(':') && x.path !== '/health')) {
      for (const who of [b.as.owner, b.as.customer]) {
        const res = await send(who, r, r.path);
        const found = (JSON.stringify(res.body).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? []) as string[];
        seen += found.length;
        if (found.some((id) => foreign.has(id))) wrong.push(key(r));
      }
    }
    expect(wrong).toEqual([]);
    expect(seen).toBeGreaterThan(50);
  });

  it('an id of another wholesaler inside a request is refused too', async () => {
    const [A, B] = [idsA, idsB];
    const line = (productId: string) => [{ productId, quantity: 1 }];
    const tries: Array<[string, ReturnType<World['as']['owner']['get']>]> = [
      ['product in an order', b.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: line(A.products![0]!) })],
      ['customer in an order', b.as.sales.post('/api/v1/orders', { customerId: A.customers![0], paymentChoice: 'on_arrival', lines: line(B.products![0]!) })],
      ['brand in a product', b.as.owner.post('/api/v1/products', { productType: 'cosmetic', brandId: A.brands![0], categoryId: B.categories![0], unit: 'box', packSize: '1', costPrice: '1.00', sellingPrice: '1.00', cosmetic: {}, nameAr: 'x', nameEn: 'x', trackBatches: false })],
      ['product in an offer', b.as.owner.post('/api/v1/offers', { offerType: 'discount', productId: A.products![0], discountPercent: '10' })],
      ['product in a stock change', b.as.owner.post('/api/v1/stock/adjustments', { productId: A.products![0], countedQuantity: 1, reason: 'x' })],
      ['supplier in a receipt', b.as.owner.post('/api/v1/receipts', { supplierId: A.suppliers![0] })],
      ['supplier in a payment', b.as.owner.post('/api/v1/supplier-payments', { supplierId: A.suppliers![0], amount: '1.00', method: 'cash', paidOn: '2026-01-01' })],
      ['supplier invoice in a payment', b.as.owner.post('/api/v1/supplier-payments', { supplierId: B.suppliers![0], receiptId: A.receipts![0], amount: '1.00', method: 'cash', paidOn: '2026-01-01' })],
      ['invoice in a payment', b.as.owner.post('/api/v1/payments', { invoiceId: A.invoices![0], amount: '1.00', method: 'cash', paidOn: '2026-01-01' })],
      ['order in a return', b.as.owner.post('/api/v1/returns', { orderId: A.orders![0], reason: 'damaged', lines: [{ orderLineId: A.order_lines![0], quantity: 1 }] })],
      ['order in a trip', b.as.owner.post('/api/v1/trips', { deliveryPersonId: b.userIds.delivery, orderIds: [A.orders![0]] })],
      ['person in a trip', b.as.owner.post('/api/v1/trips', { deliveryPersonId: a.userIds.delivery, orderIds: [B.orders![0]] })],
    ];
    const wrong: string[] = [];
    for (const [what, t] of tries) {
      const { status } = await t;
      if (status < 400 || status >= 500) wrong.push(`${what}: ${status}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('strange input never breaks the server', () => {
  it('an empty body, wrong types, and an id that is not an id give an answer, not a server error', async () => {
    const wrong: string[] = [];
    // Ending the session would end the test
    for (const r of routes.filter((x) => !x.path.startsWith('/auth/') && x.path !== '/health')) {
      const who = r.path.endsWith('/answer') || r.path.startsWith('/my/') ? b.as.customer : b.as.owner;
      // Every own document, because a draft and a finished one take different paths
      const own = r.path.includes(':id') ? idsB[tableOf(r)!]! : [''];
      const junk = r.path.replace(/:\w+/g, "x'1");
      const tries: Array<[string, object]> = [[junk, {}]];
      for (const id of own) {
        const real = r.path.replace(':id', id).replace(':lineId', idsB.order_lines![0]!);
        tries.push([real, { reason: 5, lines: 'x', picks: null, name: [], amount: {}, days: [null], rows: 7, file: 'x' }]);
        // Only edits: an empty action such as "accept" is a real action
        if (r.method === 'PATCH') tries.push([real, {}]);
        if (r.method === 'GET') tries.push([`${real}?page=-1&limit=abc&from=x&to=2026-99-99&status=x&q=%25%00'&customerId=x`, {}]);
      }
      for (const [path, body] of tries) {
        const { status } = await send(who, r, path, body);
        if (status >= 500) wrong.push(`${key(r)} ${path.slice(0, 60)} ${JSON.stringify(body)}: ${status}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
