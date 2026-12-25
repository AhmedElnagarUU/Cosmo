import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { withTenant } from '../src/core/db';
import { setup, type Client } from './helpers';
import { newWorld, steps, type World } from './world';

// A long day of random work: orders, changes, trips, refusals, payments, returns, and receipts, in any order.
// After every step the books must still add up (C-08, C-09). This finds mistakes in combinations nobody thought of.
//
// The same seed always gives the same day. To repeat a failure: BOOKS_SEED=<seed> pnpm --filter @cosmo/api test books
// To look harder: BOOKS_STEPS=2000

const SEED = Number(process.env.BOOKS_SEED ?? 20261225);
const STEPS = Number(process.env.BOOKS_STEPS ?? 250);

let state = SEED;
function random() {
  // mulberry32: small, and the same on every computer
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const upTo = (n: number) => 1 + Math.floor(random() * n);
const one = <T>(list: T[]): T | undefined => list[Math.floor(random() * list.length)];

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

// Each rule returns the rows that break it, so an empty answer is good
const RULES: Record<string, string> = {
  'the ledger gives the stock of every batch': `
    select b.id, b.batch_number, s.state, s.now, coalesce(m.total, 0) as ledger
    from batches b
    cross join lateral (values ('sellable', b.qty_sellable), ('damaged', b.qty_damaged), ('expired', b.qty_expired), ('held', b.qty_held)) s(state, now)
    left join (select batch_id, stock_state::text as state, sum(quantity_change) as total from stock_movements where batch_id is not null group by 1, 2) m
      on m.batch_id = b.id and m.state = s.state
    where s.now <> coalesce(m.total, 0)`,
  'the stock of a product is the sum of its batches': `
    select p.product_id, p.on_hand_sellable, p.held, sum(b.qty_sellable) as sellable, sum(b.qty_held) as held_in_batches
    from product_stock p left join batches b using (product_id) group by p.product_id
    having p.on_hand_sellable <> coalesce(sum(b.qty_sellable), 0) or p.held <> coalesce(sum(b.qty_held), 0)`,
  'reserved stock is what open orders wait for, with free units': `
    select p.product_id, p.reserved, coalesce(o.n, 0) as open_orders from product_stock p
    left join (select l.product_id, sum(l.current_qty + l.bonus_qty) as n from order_lines l join orders o on o.id = l.order_id
      where o.status in ('placed', 'waiting_for_customer', 'accepted', 'preparing', 'ready') group by 1) o using (product_id)
    where p.reserved <> coalesce(o.n, 0)`,
  'the ledger gives the reserved stock': `
    select p.product_id, p.reserved, sum(m.reserved_change) from product_stock p left join stock_movements m using (product_id)
    group by p.product_id having p.reserved <> coalesce(sum(m.reserved_change), 0)`,
  'an order total is the sum of its lines': `
    select o.id, o.total, o.subtotal, o.discount_total, sum(l.line_total) as lines from orders o join order_lines l on l.order_id = o.id
    group by o.id having o.total <> sum(l.line_total) or o.subtotal - o.discount_total <> o.total`,
  'an invoice is the same as its order, and as its lines': `
    select i.id, i.total, o.total as order_total, coalesce(sum(l.line_total), 0) as lines from invoices i join orders o on o.id = i.order_id
    left join invoice_lines l on l.invoice_id = i.id where i.status <> 'cancelled'
    group by i.id, o.total having i.total <> o.total or i.total <> coalesce(sum(l.line_total), 0)`,
  'what is paid on an invoice is its confirmed payments': `
    select i.id, i.confirmed_paid, coalesce(sum(p.amount), 0) as payments from invoices i
    left join payments p on p.invoice_id = i.id and p.status = 'confirmed' where i.status <> 'cancelled'
    group by i.id having i.confirmed_paid <> coalesce(sum(p.amount), 0)`,
  'the status of an invoice follows the money': `
    select id, status, total, confirmed_paid, return_credit from invoices where status <> 'cancelled' and status::text <>
      case when confirmed_paid + return_credit >= total then 'paid' when confirmed_paid + return_credit = 0 then 'unpaid' else 'partially_paid' end`,
  'every delivered order has one invoice, and a stopped order has none': `
    select o.id, o.status, count(i.id) from orders o left join invoices i on i.order_id = o.id and i.status <> 'cancelled'
    group by o.id having (o.status = 'delivered' and count(i.id) <> 1) or (o.status in ('cancelled', 'rejected') and count(i.id) <> 0)`,
  'nobody returns more than was delivered': `
    select l.id, l.current_qty + l.bonus_qty as delivered, sum(r.quantity) as returned from order_lines l
    join customer_return_lines r on r.order_line_id = l.id join customer_returns c on c.id = r.customer_return_id and c.status <> 'cancelled'
    group by l.id having sum(r.quantity) > l.current_qty + l.bonus_qty`,
  'the picks of a prepared order are exactly the order': `
    select l.id, l.current_qty + l.bonus_qty as need, coalesce(sum(k.quantity), 0) as picked from order_lines l
    join orders o on o.id = l.order_id and o.status in ('ready', 'out_for_delivery', 'delivered') left join picks k on k.order_line_id = l.id
    group by l.id having l.current_qty + l.bonus_qty <> coalesce(sum(k.quantity), 0)`,
};

let w: World;
let customers: Client[];
let products: string[];
let supplierId: string;

async function broken() {
  return withTenant(db, w.wholesalerId, async (trx) => {
    const out: Record<string, unknown> = {};
    for (const [rule, query] of Object.entries(RULES)) {
      const { rows } = await sql.raw(query).execute(trx);
      if (rows.length) out[rule] = rows;
    }
    return out;
  });
}
const rowsOf = <T>(query: string) => withTenant(db, w.wholesalerId, async (trx) => (await sql.raw<T>(query).execute(trx)).rows);
const ordersIn = (...status: string[]) => rowsOf<{ id: string; customer_id: string }>(`select id, customer_id from orders where status in (${status.map((s) => `'${s}'`).join(',')}) order by order_number`);

async function fresh() {
  w = await newWorld(ownerDb, app);
  customers = [w.as.customer, (await w.newCustomer('Second pharmacy')).c];
  products = [await w.product('Batches', { batches: true, stock: 400, price: '10.00' }), await w.product('Simple', { stock: 400, price: '3.33' }), await w.product('Scarce', { stock: 25, price: '99.99' })];
  await w.as.owner.post('/api/v1/offers', { offerType: 'bonus', productId: products[0], buyQuantity: 10, freeQuantity: 1 }).expect(201);
  await w.as.owner.post('/api/v1/offers', { offerType: 'discount', productId: products[1], discountPercent: '7.5' }).expect(201);
  supplierId = (await w.as.stock_manager.post('/api/v1/suppliers', { name: 'Supplier' }).expect(201)).body.id;
}

describe('the books after a long random day', () => {
  // How often each kind of work really happened. One that is refused by a rule is fine, but it must also work sometimes.
  const done: Record<string, number> = {};
  // The moment of the invoice (C-58) changes the order in which money and goods are written
  it.each(['on_delivered', 'on_accepted'])(`stay right after each of ${STEPS} steps, with invoices made %s (seed ${SEED})`, { timeout: 60_000 + STEPS * 500 }, async (invoiceTiming) => {
    state = SEED;
    await fresh();
    const { as } = w;
    await as.owner.patch('/api/v1/settings', { invoiceTiming }).expect(200);
    const s = steps(w);
    const work: Record<string, () => Promise<Array<{ status: number; body: unknown }>>> = {
      order: async () => {
        const chosen = products.filter(() => random() < 0.6);
        if (!chosen.length) return [];
        return [await one(customers)!.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: chosen.map((productId) => ({ productId, quantity: upTo(24), mustHave: random() < 0.5 })) })];
      },
      accept: async () => {
        const o = one(await ordersIn('placed'));
        if (!o) return [];
        const lines = await rowsOf<{ id: string; current_qty: number }>(`select id, current_qty from order_lines where order_id = '${o.id}' order by line_order`);
        const changes = random() < 0.4 ? [{ orderLineId: lines[0]!.id, newQuantity: Math.floor(random() * lines[0]!.current_qty), reason: 'not_found' }] : [];
        return [await as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { changes })];
      },
      answer: async () => {
        const o = one(await ordersIn('waiting_for_customer'));
        if (!o) return [];
        const who = o.customer_id === w.customerId ? customers[0]! : customers[1]!;
        return [await who.post(`/api/v1/orders/${o.id}/answer`, { answer: random() < 0.7 ? 'accept_change' : 'cancel' })];
      },
      reject: async () => {
        const o = random() < 0.4 ? one(await ordersIn('placed')) : undefined;
        return o ? [await as.stock_manager.post(`/api/v1/orders/${o.id}/reject`, { reason: 'No' })] : [];
      },
      cancel: async () => {
        const o = random() < 0.4 ? one(await ordersIn('placed', 'waiting_for_customer', 'accepted', 'preparing', 'ready')) : undefined;
        return o ? [await as.owner.post(`/api/v1/orders/${o.id}/cancel`, { reason: 'No' })] : [];
      },
      prepare: async () => {
        const o = one(await ordersIn('accepted', 'preparing'));
        if (!o) return [];
        const start = await as.stock_manager.post(`/api/v1/orders/${o.id}/start-preparing`);
        if (start.status !== 200) return [start];
        const { lines } = start.body as { lines: Array<{ orderLineId: string; quantity: number; recommended: object[] }> };
        if (random() < 0.25 && lines[0]) {
          return [start, await as.stock_manager.post(`/api/v1/orders/${o.id}/lines/${lines[0].orderLineId}/reduce`, { newQuantity: Math.floor(random() * lines[0].quantity), reason: 'damaged' })];
        }
        const answers = [start];
        for (const l of lines) answers.push(await as.stock_manager.put(`/api/v1/orders/${o.id}/lines/${l.orderLineId}/picks`, { picks: l.recommended }));
        // Half of the time the preparation is left open
        if (random() < 0.7) answers.push(await as.stock_manager.post(`/api/v1/orders/${o.id}/confirm-preparation`));
        return answers;
      },
      trip: async () => {
        const ready = (await as.delivery_manager.get('/api/v1/ready-orders')).body.items as Array<{ id: string }>;
        if (!ready.length) return [];
        const t = await as.delivery_manager.post('/api/v1/trips', { deliveryPersonId: w.userIds.delivery, orderIds: ready.slice(0, upTo(3)).map((o) => o.id) });
        return [t, await as.delivery.post(`/api/v1/trips/${t.body.id}/start`)];
      },
      deliver: async () => {
        const stop = one(await rowsOf<{ id: string; order_id: string }>(`select x.id, x.order_id from trip_stops x join trips t on t.id = x.trip_id where t.status = 'in_progress' and x.result = 'waiting' order by t.trip_number, x.stop_position`));
        if (!stop) return [];
        const lines = await rowsOf<{ id: string; n: number }>(`select id, current_qty + bonus_qty as n from order_lines where order_id = '${stop.order_id}' and current_qty > 0 order by line_order`);
        const refused = random() < 0.3 && lines[0] ? [{ orderLineId: lines[0].id, quantity: upTo(lines[0].n) }] : [];
        return [await as.delivery.post(`/api/v1/trip-stops/${stop.id}/deliver`, { refused, refusedReason: 'Broken' })];
      },
      fail: async () => {
        const stop = random() < 0.4 ? one(await rowsOf<{ id: string }>(`select x.id from trip_stops x join trips t on t.id = x.trip_id where t.status = 'in_progress' and x.result = 'waiting' order by t.trip_number, x.stop_position`)) : undefined;
        return stop ? [await as.delivery.post(`/api/v1/trip-stops/${stop.id}/fail`, { reason: 'not_available' })] : [];
      },
      goodsBack: async () => {
        const stop = one((await as.stock_manager.get('/api/v1/trip-stops/goods-to-return')).body.items as Array<{ stopId?: string; id?: string }>);
        return stop ? [await as.stock_manager.post(`/api/v1/trip-stops/${stop.stopId ?? stop.id}/goods-back`)] : [];
      },
      doorPayment: async () => {
        const stop = one(await rowsOf<{ id: string; left: string }>(`select x.id, i.total - i.confirmed_paid - i.return_credit as left from trip_stops x join invoices i on i.order_id = x.order_id and i.status in ('unpaid', 'partially_paid') where x.result = 'delivered' order by i.invoice_number`));
        return stop ? [await as.delivery.post(`/api/v1/trip-stops/${stop.id}/payments`, { method: 'cash', amount: random() < 0.5 ? stop.left : '1.00' })] : [];
      },
      decidePayment: async () => {
        const p = one(await rowsOf<{ id: string }>(`select id from payments where status = 'waiting' order by created_at`));
        if (!p) return [];
        return [random() < 0.75 ? await as.accountant.post(`/api/v1/payments/${p.id}/confirm`) : await as.accountant.post(`/api/v1/payments/${p.id}/reject`, { reason: 'No' })];
      },
      officePayment: async () => {
        const i = one(await rowsOf<{ id: string; left: string }>(`select id, total - confirmed_paid - return_credit as left from invoices where status in ('unpaid', 'partially_paid') order by invoice_number`));
        // Sometimes one pound too much, which must be refused
        return i ? [await as.accountant.post('/api/v1/payments', { invoiceId: i.id, amount: (Number(i.left) + (random() < 0.2 ? 1 : 0)).toFixed(2), method: 'cash', paidOn: '2026-01-01' })] : [];
      },
      cancelPayment: async () => {
        const p = one(await rowsOf<{ id: string }>(`select id from payments where status = 'confirmed' order by created_at`));
        return p ? [await as.accountant.post(`/api/v1/payments/${p.id}/cancel`, { reason: 'Mistake' })] : [];
      },
      return: async () => {
        const o = one(await ordersIn('delivered'));
        if (!o) return [];
        const l = one(await rowsOf<{ id: string; n: number }>(`select id, current_qty + bonus_qty as n from order_lines where order_id = '${o.id}' and current_qty > 0 order by line_order`));
        return l ? [await as.sales.post('/api/v1/returns', { orderId: o.id, reason: 'damaged', lines: [{ orderLineId: l.id, quantity: upTo(l.n) }] })] : [];
      },
      checkReturn: async () => {
        const r = one(await rowsOf<{ id: string }>(`select id from customer_returns where status = 'requested' order by return_number`));
        if (!r) return [];
        const lines = await rowsOf<{ id: string }>(`select id from customer_return_lines where customer_return_id = '${r.id}'`);
        return [await as.stock_manager.post(`/api/v1/returns/${r.id}/check`, { lines: lines.map((l) => ({ lineId: l.id, condition: random() < 0.6 ? 'sellable' : 'damaged' })) })];
      },
      receipt: async () => {
        const r = await as.stock_manager.post('/api/v1/receipts', { supplierId });
        const lines = [
          { productId: products[0], batchNumber: `B${upTo(4)}`, expiryDate: '2092-01-31', quantity: upTo(40), costPrice: '7.10' },
          { productId: products[2], quantity: upTo(10), costPrice: '80.00' },
        ];
        const filled = await as.stock_manager.patch(`/api/v1/receipts/${r.body.id}`, { lines });
        return [r, filled, await as.stock_manager.post(`/api/v1/receipts/${r.body.id}/confirm`)];
      },
      supplierReturn: async () => {
        const b = one(await rowsOf<{ id: string; product_id: string; qty_damaged: number }>(`select id, product_id, qty_damaged from batches order by created_at, batch_number`))!;
        return [await as.stock_manager.post('/api/v1/supplier-returns', { supplierId, reason: 'damaged', lines: [{ productId: b.product_id, batchId: b.id, stockState: b.qty_damaged ? 'damaged' : 'sellable', quantity: upTo(5) }] })];
      },
      count: async () => {
        const b = one(await rowsOf<{ id: string; product_id: string; qty_sellable: number }>(`select id, product_id, qty_sellable from batches order by created_at, batch_number`))!;
        return [await as.stock_manager.post('/api/v1/stock/adjustments', { productId: b.product_id, batchId: b.id, countedQuantity: Math.max(0, b.qty_sellable + upTo(21) - 11), reason: 'Count' })];
      },
      damage: async () => {
        const b = one(await rowsOf<{ id: string; product_id: string }>(`select id, product_id from batches where qty_sellable > 0 order by created_at, batch_number`));
        return b ? [await as.stock_manager.post('/api/v1/stock/damaged', { productId: b.product_id, batchId: b.id, kind: random() < 0.5 ? 'damaged' : 'lost', quantity: upTo(4), reason: 'Fell' })] : [];
      },
    };
    // The normal path is chosen more often, so orders reach the end
    const names = [...Object.keys(work), 'order', 'order', 'accept', 'accept', 'prepare', 'prepare', 'trip', 'deliver', 'deliver'];

    expect(await broken()).toEqual({});
    for (let i = 1; i <= STEPS; i++) {
      const name = one(names)!;
      const answers = await work[name]!();
      const last = answers.at(-1);
      const where = `step ${i}, ${name}`;
      for (const a of answers) if (a.status >= 500) throw new Error(`${where}: server error ${JSON.stringify(a.body)}`);
      if (last && last.status < 300) done[name] = (done[name] ?? 0) + 1;
      expect(await broken(), where).toEqual({});
    }
    if (invoiceTiming === 'on_accepted') {
      // The days were real ones: every kind of work happened
      expect(Object.keys(work).filter((n) => !done[n])).toEqual([]);
    }
    // And an order still goes from start to end
    await s.delivered(products[1]!, 1);
    expect(await broken()).toEqual({});
  });

  it('stay right when many people press at the same moment', async () => {
    await fresh();
    const product = await w.product('Wanted', { stock: 30 });
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => customers[i % 2]!.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId: product, quantity: 5 }] })));
    const placed = answers.filter((a) => a.status === 201);
    expect(placed).toHaveLength(6);
    expect(answers.filter((a) => a.status !== 201 && a.status !== 409)).toEqual([]);

    // The same button pressed by two people: it happens once
    const id = placed[0]!.body.id as string;
    const accepted = await Promise.all([1, 2, 3].map(() => w.as.stock_manager.post(`/api/v1/orders/${id}/accept`)));
    expect(accepted.filter((a) => a.status === 200)).toHaveLength(1);
    const cancelled = await Promise.all(placed.slice(1, 4).flatMap((o) => [1, 2].map(() => w.as.owner.post(`/api/v1/orders/${o.body.id}/cancel`, { reason: 'No' }))));
    expect(cancelled.filter((a) => a.status === 200)).toHaveLength(3);
    const d = await steps(w).delivered(product, 5);
    const invoice = (await w.as.accountant.get('/api/v1/invoices?limit=100')).body.items.find((i: { orderId?: string; orderNumber?: string; id: string }) => i.orderId === d.orderId) ?? (await rowsOf<{ id: string }>(`select id from invoices where order_id = '${d.orderId}'`))[0];
    const paid = await Promise.all([1, 2, 3].map(() => w.as.accountant.post('/api/v1/payments', { invoiceId: invoice.id, amount: '50.00', method: 'cash', paidOn: '2026-01-01' })));
    expect(paid.filter((a) => a.status === 201)).toHaveLength(1);
    expect(await broken()).toEqual({});
  });
});
