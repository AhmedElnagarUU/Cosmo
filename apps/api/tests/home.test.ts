import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { ACTIONS, BOXES, type Action, type Box } from '@cosmo/shared';
import { firstLogin, setup, uniquePhone, type Client } from './helpers';
import { newWorld, steps, type World } from './world';

// HOME-01: every line of "Do this now" opens a list with exactly that number of items
const LISTS: Record<string, { needs: Action; path: string; pick?: (body: any) => unknown[] }> = {
  orderProblems: { needs: 'orders.decide', path: '/orders?problem=1&limit=100' },
  lateOrders: { needs: 'orders.follow', path: '/orders?late=1&limit=100' },
  failedDeliveries: { needs: 'goodsBack.list', path: '/trip-stops/goods-to-return' },
  expiredReturns: { needs: 'returns.check', path: '/returns?collectSoon=1' },
  overdueInvoices: { needs: 'money.manage', path: '/invoices?overdue=1&limit=100' },
  lateSupplierInvoices: { needs: 'money.manage', path: '/receipts?pay=late&limit=100' },
  acceptOrders: { needs: 'orders.decide', path: '/orders?status=placed&limit=100' },
  newPasswords: { needs: 'customers.manage', path: '/password-reset-requests' },
  prepareOrders: { needs: 'orders.prepare', path: '/orders?status=accepted,preparing&limit=100' },
  planOrders: { needs: 'trips.plan', path: '/ready-orders' },
  // The page shows trips that are finished apart from the others
  driveTrips: { needs: 'trips.drive', path: '/my/trips', pick: (b) => b.items.filter((t: { status: string }) => t.status !== 'finished') },
  checkCash: { needs: 'money.manage', path: '/trips?status=finished' },
  confirmPayments: { needs: 'money.manage', path: '/payments?status=waiting' },
  checkReturns: { needs: 'returns.check', path: '/returns?status=requested' },
  settleReturns: { needs: 'money.manage', path: '/returns?toSettle=1' },
  expired: { needs: 'stock.manage', path: '/stock/near-expiry', pick: (b) => b.expired },
  nearExpiry: { needs: 'stock.manage', path: '/stock/near-expiry', pick: (b) => b.nearExpiry },
  outOfStock: { needs: 'stock.manage', path: '/products?stock=out&limit=100' },
};
const KEYS = Object.keys(LISTS);
type Line = { key: string; count: number };

const { app, ownerDb } = setup();
let w: World;
const people: Partial<Record<Box, Client>> = {};
const home = async (c: Client) => (await c.get('/api/v1/dashboard').expect(200)).body as { todo: Line[]; today?: { date: string; sales: string; unpaid: string } };
const listOf = async (c: Client, key: string) => {
  const { path, pick } = LISTS[key]!;
  const { body } = await c.get('/api/v1' + path).expect(200);
  return pick ? pick(body) : (body.items as unknown[]);
};

beforeAll(async () => {
  w = await newWorld(ownerDb, app);
  for (const box of BOXES) {
    const phone = uniquePhone();
    const made = (await w.owner.post('/api/v1/employees', { name: `${box} ${phone}`, phone, boxes: [box] }).expect(201)).body;
    people[box] = await firstLogin(app, w.loginCode, phone, made.temporaryPassword);
  }
}, 60_000);

describe('the home page of employees (HOME-01, OWN-09)', () => {
  it('is empty without work', async () => {
    const h = await home(w.owner);
    expect(h.todo).toEqual([]);
    expect(h.today).toMatchObject({ sales: '0.00', unpaid: '0.00' });
  });

  it('every line has the number of its list, for the owner and for every box', async () => {
    const { as } = w;
    const s = steps(w);
    const p = await w.product('Many', { stock: 500 });
    await w.product('Empty', { stock: 0 });
    const batches = await w.product('Batches', { batches: true });

    // Delivered: one return to check, one to settle, one late invoice, and a payment that waits
    const [one, two] = [await s.delivered(p, 4), await s.delivered(p, 6)];
    await as.delivery.post(`/api/v1/trip-stops/${one.stopId}/payments`, { method: 'cash', amount: '20.00' }).expect(201);
    for (const d of [one, two]) await as.sales.post('/api/v1/returns', { orderId: d.orderId, reason: 'damaged', lines: [{ orderLineId: d.lineId, quantity: 1 }] }).expect(201);
    await w.inDb((trx) => sql`update invoices set payment_choice = 'credit', invoice_date = invoice_date - 40, due_date = invoice_date - 10 where order_id = ${two.orderId}`.execute(trx));
    await w.inDb((trx) => sql`update customer_returns set status = 'completed', left_over = 5 where order_id = ${two.orderId}`.execute(trx));
    // Expired goods, asked for 10 days ago: 5 days left (C-114). One from today is not urgent yet
    const three = await s.delivered(p, 3);
    for (const days of [10, 0]) {
      const r = (await as.sales.post('/api/v1/returns', { orderId: three.orderId, reason: 'expired', lines: [{ orderLineId: three.lineId, quantity: 1 }] }).expect(201)).body;
      await w.inDb((trx) => sql`update customer_returns set created_at = created_at - ${days} * interval '1 day' where id = ${r.id}`.execute(trx));
    }
    // One supplier invoice that is late (C-118)
    const supplier = (await as.stock_manager.post('/api/v1/suppliers', { name: 'Late supplier' }).expect(201)).body.id;
    await as.accountant.post(`/api/v1/suppliers/${supplier}/old-debt`, { amount: '5.00', dueDate: '2020-01-01' }).expect(200);
    // A trip with one failed stop, a trip that is only planned, and one order without a trip
    const ready = async (n: number) => {
      const o = await s.order(p, n);
      await s.accept(o.id);
      await s.prepare(o.id);
      return o.id as string;
    };
    const failed = await s.start((await s.trip([await ready(1)])).id);
    await as.delivery.post(`/api/v1/trip-stops/${failed.stops[0].id}/fail`, { reason: 'refused' }).expect(200);
    await s.trip([await ready(2)]);
    await ready(3);
    // Two problems in one order are one line, and a solved one or one in a cancelled order is none (C-111)
    const problem = async (reasons: string[]) => {
      const o = await s.order(p, 1);
      await as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(200);
      for (const reason of reasons) await as.stock_manager.post(`/api/v1/orders/${o.id}/problems`, { reason }).expect(200);
      return o.id as string;
    };
    await s.prepare(await problem(['Broken', 'Not found']));
    await as.owner.post(`/api/v1/orders/${await problem(['Broken'])}/cancel`, { reason: 'No' }).expect(200);
    // Orders that wait: two to prepare, three new, and one of them late
    for (const n of [1, 2]) await s.accept((await s.order(p, n)).id);
    const placed = [await s.order(p, 1), await s.order(p, 2), await s.order(p, 3)];
    await w.inDb((trx) => sql`update orders set reported_to_owner = true where id = ${placed[0].id}`.execute(trx));
    // An accepted order stays marked as reported, but it is not late any more
    await w.inDb((trx) => sql`update orders set reported_to_owner = true where wholesaler_id = ${w.wholesalerId} and status = 'accepted'`.execute(trx));
    // The night job has not moved this batch yet. The list shows it as expired already
    await w.inDb((trx) => sql`update batches set expiry_date = '2020-01-31' where product_id = ${batches} and batch_number = 'B1'`.execute(trx));
    await w.inDb((trx) => sql`update batches set expiry_date = current_date + 30 where product_id = ${batches} and batch_number = 'B2'`.execute(trx));
    // Passwords: only the owner helps employees
    for (const user of [sql`select user_id from customers where id = ${w.customerId}`, sql`select ${w.userIds.sales}::uuid as user_id`]) {
      await w.inDb((trx) => sql`insert into password_reset_requests (wholesaler_id, user_id) select ${w.wholesalerId}, x.user_id from (${user}) x`.execute(trx));
    }

    const owner = await home(w.owner);
    // The owner drives no trip here. Everything else waits, the most urgent first
    expect(owner.todo.map((l) => l.key)).toEqual(KEYS.filter((k) => k !== 'driveTrips'));
    expect(Object.fromEntries(owner.todo.map((l) => [l.key, l.count]))).toMatchObject({ orderProblems: 1, lateOrders: 1, acceptOrders: 3, prepareOrders: 2, planOrders: 2, newPasswords: 2, expired: 1, nearExpiry: 1, outOfStock: 1 });

    for (const [who, c] of [['owner', w.owner], ['driver', as.delivery], ...Object.entries(people)] as Array<[string, Client]>) {
      for (const { key, count } of (await home(c)).todo) expect(await listOf(c, key), `${who}: ${key}`).toHaveLength(count);
    }
    expect((await home(as.delivery)).todo).toEqual([{ key: 'driveTrips', count: 1 }]);
    expect((await home(people.selling!)).todo).toEqual([{ key: 'lateOrders', count: 1 }, { key: 'newPasswords', count: 1 }]);
  });

  it('each box adds only its own lines, and only the owner sees amounts', async () => {
    for (const box of BOXES) {
      const h = await home(people[box]!);
      const mine = KEYS.filter((k) => k !== 'driveTrips' && (ACTIONS[LISTS[k]!.needs] as readonly Box[]).includes(box));
      expect(h.todo.map((l) => l.key), box).toEqual(mine);
      expect(h.today, box).toBeUndefined();
    }
    await w.as.customer.get('/api/v1/dashboard').expect(403);
  });

  it('the two amounts of the owner match the sales report and the unpaid invoices', async () => {
    const { today } = await home(w.owner);
    const sales = (await w.owner.get(`/api/v1/reports/sales?from=${today!.date}&to=${today!.date}`).expect(200)).body;
    const unpaid = (await w.owner.get('/api/v1/invoices?status=open&limit=100').expect(200)).body.items as Array<{ remaining: string }>;
    expect(today!.sales).toBe(sales.total);
    expect(Number(today!.unpaid)).toBe(unpaid.reduce((sum, i) => sum + Number(i.remaining), 0));
    expect(Number(today!.unpaid)).toBeGreaterThan(0);
  });

  it('a customer cannot ask which orders are late', async () => {
    const all = (await w.as.customer.get('/api/v1/orders').expect(200)).body.total;
    expect((await w.as.customer.get('/api/v1/orders?late=1').expect(200)).body.total).toBe(all);
  });
});
