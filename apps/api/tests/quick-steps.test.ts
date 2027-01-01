import { beforeAll, describe, expect, it } from 'vitest';
import { firstLogin, setup, uniquePhone, type Client } from './helpers';
import { newWorld, steps, type World } from './world';

// C-110: one tap does several steps, all of them or none, and a second tap counts once
const { app, ownerDb } = setup();
let w: World;
let s: ReturnType<typeof steps>;
let accepts: Client; // only the box "Orders"
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
  s = steps(w);
  const phone = uniquePhone();
  const made = (await w.owner.post('/api/v1/employees', { name: 'Accepts Samir', phone, boxes: ['orders'] }).expect(201)).body;
  accepts = await firstLogin(app, w.loginCode, phone, made.temporaryPassword);
});

const orderOf = async (id: string) => (await w.owner.get(`/api/v1/orders/${id}`).expect(200)).body;
const tripOf = async (id: string) => (await w.owner.get(`/api/v1/trips/${id}`).expect(200)).body;
const viewOf = async (id: string) => (await w.as.stock_manager.get(`/api/v1/orders/${id}/preparation`).expect(200)).body;
type Line = { orderLineId: string; recommended: Array<{ batchId: string; quantity: number }>; batches: Array<{ batchId: string; batchNumber: string }> };
const suggested = (v: { lines: Line[] }) => v.lines.map((l) => ({ orderLineId: l.orderLineId, picks: l.recommended }));

describe('accept and prepare (STK-04)', () => {
  it('does both, in the right order, and a second tap changes nothing', async () => {
    const o = await s.order(await w.product('Both'), 2);
    for (let i = 0; i < 2; i++) expect((await w.as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(200)).body.status).toBe('preparing');
    expect((await orderOf(o.id)).history.map((h: { to: string }) => h.to)).toEqual(['placed', 'accepted', 'preparing']);
    // The order is with this person now (C-77)
    await w.owner.post(`/api/v1/orders/${o.id}/start-preparing`).expect(409);
  });

  it('needs both boxes, and accepts nothing without them', async () => {
    const o = await s.order(await w.product('One box'), 2);
    await accepts.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(403);
    expect((await orderOf(o.id)).status).toBe('placed');
    expect((await accepts.post(`/api/v1/orders/${o.id}/accept`).expect(200)).body.status).toBe('accepted');
  });

  it('waits for the customer when a "must have" product is short (C-39)', async () => {
    const productId = await w.product('Must');
    const o = (await w.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId, quantity: 3, mustHave: true }] }).expect(201)).body;
    const changes = [{ orderLineId: (await orderOf(o.id)).lines[0].id, newQuantity: 1, reason: 'not_found' }];
    expect((await w.as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true, changes }).expect(200)).body.status).toBe('waiting_for_customer');
  });
});

describe('everything is picked (STK-11)', () => {
  const started = async (lines: Array<{ productId: string; quantity: number }>) => {
    const o = (await w.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines }).expect(201)).body;
    await w.as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(200);
    return o.id as string;
  };

  it('10 products are ready in two taps', async () => {
    const products = await Promise.all(Array.from({ length: 10 }, (_, i) => w.product(`Ten ${i}`, { batches: true })));
    const id = await started(products.map((productId, i) => ({ productId, quantity: i + 1 })));
    const lines = suggested(await viewOf(id));
    for (let i = 0; i < 2; i++) await w.as.stock_manager.post(`/api/v1/orders/${id}/confirm-preparation`, { lines }).expect(200);
    const o = await orderOf(id);
    expect(o.status).toBe('ready');
    expect(o.history.filter((h: { to: string }) => h.to === 'ready')).toHaveLength(1);
    expect((await viewOf(id)).lines.map((l: { picked: number }) => l.picked)).toEqual(products.map((_, i) => i + 1));
    // Other batches after it is ready are refused, not ignored
    await w.as.stock_manager.post(`/api/v1/orders/${id}/confirm-preparation`, { lines: lines.slice(1) }).expect(409);
  });

  it('saves nothing when one product cannot be picked', async () => {
    const [a, b] = [await w.product('Fine', { batches: true }), await w.product('Gone', { batches: true })];
    const id = await started([{ productId: a, quantity: 2 }, { productId: b, quantity: 2 }]);
    const lines = suggested(await viewOf(id));
    const send = (changed: typeof lines, status: number) => w.as.stock_manager.post(`/api/v1/orders/${id}/confirm-preparation`, { lines: changed }).expect(status);
    // Too few, too many, and a batch of another product
    await send([lines[0]!, { ...lines[1]!, picks: [{ ...lines[1]!.picks[0]!, quantity: 1 }] }], 409);
    await send([lines[0]!, { ...lines[1]!, picks: [{ ...lines[1]!.picks[0]!, quantity: 3 }] }], 409);
    await send([lines[0]!, { ...lines[1]!, picks: lines[0]!.picks }], 409);
    // An expired batch is never picked (C-55)
    await w.inDb((trx) => trx.updateTable('batches').set({ expiry_date: '2020-01-31' }).where('id', '=', lines[1]!.picks[0]!.batchId).execute());
    const refused = await send(lines, 409);
    expect(refused.body.error.message).toContain('Gone');
    const v = await viewOf(id);
    expect(v.status).toBe('preparing');
    expect(v.lines.map((l: { picked: number }) => l.picked)).toEqual([0, 0]);
    await send(suggested(v), 200);
  });

  it('records another batch once (C-14)', async () => {
    const p = await w.product('Other batch', { batches: true });
    const id = await started([{ productId: p, quantity: 2 }]);
    const l = (await viewOf(id)).lines[0] as Line;
    const picks = [{ batchId: l.batches.find((x) => x.batchNumber === 'B2')!.batchId, quantity: 2 }];
    await w.as.stock_manager.put(`/api/v1/orders/${id}/lines/${l.orderLineId}/picks`, { picks }).expect(200);
    await w.as.stock_manager.post(`/api/v1/orders/${id}/confirm-preparation`, { lines: [{ orderLineId: l.orderLineId, picks }] }).expect(200);
    const log = (await w.owner.get('/api/v1/activity?type=order&limit=100').expect(200)).body.items as Array<{ action: string; entityId: string }>;
    expect(log.filter((x) => x.entityId === id && x.action === 'batch_override')).toHaveLength(1);
  });
});

describe('delivered and paid, and the cash of the trip (DEL-04, DEL-05, ACC-03)', () => {
  const onTheWay = async (...quantities: number[]) => {
    const p = await w.product('Trip');
    const ids: string[] = [];
    for (const q of quantities) {
      const o = await s.order(p, q);
      await s.accept(o.id);
      await s.prepare(o.id);
      ids.push(o.id);
    }
    return s.start((await s.trip(ids)).id);
  };
  const deliver = (stopId: string, payment: object, key?: string) => {
    const t = w.as.delivery.post(`/api/v1/trip-stops/${stopId}/deliver`, { payment });
    return key ? t.set('Idempotency-Key', key) : t;
  };
  const cash = (tripId: string, body: object) => w.as.accountant.post(`/api/v1/trips/${tripId}/cash-handover`, body);

  it('delivers and records the money once, also with two taps at the same moment', async () => {
    const t = await onTheWay(2, 1);
    const [one] = t.stops;
    await Promise.all([deliver(one.id, { method: 'cash', amount: '20.00' }, 'same-tap-0001').expect(200), deliver(one.id, { method: 'cash', amount: '20.00' }, 'same-tap-0001').expect(200)]);
    const after = (await tripOf(t.id)).stops[0];
    expect(after).toMatchObject({ result: 'delivered', toCollect: '0.00' });
    expect(after.payments).toEqual([expect.objectContaining({ amount: '20.00', method: 'cash', status: 'waiting' })]);
  });

  it('delivers nothing when the money is wrong', async () => {
    const t = await onTheWay(2);
    const stop = t.stops[0];
    await deliver(stop.id, { method: 'cash', amount: '20.01' }).expect(409);
    await deliver(stop.id, { method: 'instapay', amount: '20.00' }).expect(400);
    expect((await tripOf(t.id)).stops[0]).toMatchObject({ result: 'waiting', payments: [] });
    expect((await orderOf(stop.orderId)).status).toBe('out_for_delivery');
  });

  it('cash that matches confirms the cash payments, and only those (C-27)', async () => {
    const t = await onTheWay(1, 2, 3);
    await deliver(t.stops[0].id, { method: 'cash', amount: '10.00' }).expect(200);
    await deliver(t.stops[1].id, { method: 'instapay', amount: '20.00', reference: 'IP1' }).expect(200);
    await deliver(t.stops[2].id, { method: 'cash', amount: '30.00' }).expect(200);
    expect(await tripOf(t.id)).toMatchObject({ status: 'finished', cashExpected: '40.00', cashReceived: null });

    for (let i = 0; i < 2; i++) await cash(t.id, { cashReceived: '40.00' }).expect(200);
    const after = await tripOf(t.id);
    expect(after.stops.map((x: { payments: Array<{ status: string }> }) => x.payments[0]!.status)).toEqual(['confirmed', 'waiting', 'confirmed']);
    // InstaPay is still checked by hand, and then the trip closes
    expect(after).toMatchObject({ status: 'finished', cashReceived: '40.00' });
    await w.as.accountant.post(`/api/v1/payments/${after.stops[1].payments[0].id}/confirm`).expect(200);
    expect((await tripOf(t.id)).status).toBe('closed');
    // Every payment is in the log with its person, and the cash only once
    const log = (await w.owner.get('/api/v1/activity?limit=100').expect(200)).body.items as Array<{ action: string; entityId: string; by: string }>;
    expect(log.filter((x) => x.entityId === t.id && x.action === 'cash_handed_over')).toHaveLength(1);
    for (const x of after.stops) expect(log.filter((l) => l.entityId === x.payments[0].id && l.action === 'payment_confirmed' && l.by)).toHaveLength(1);
  });

  it('cash that does not match confirms nothing (C-27)', async () => {
    const t = await onTheWay(2);
    await deliver(t.stops[0].id, { method: 'cash', amount: '20.00' }).expect(200);
    await cash(t.id, { cashReceived: '15.00' }).expect(400);
    await cash(t.id, { cashReceived: '15.00', note: 'Five missing' }).expect(200);
    expect(await tripOf(t.id)).toMatchObject({ status: 'finished', stops: [{ payments: [{ status: 'waiting' }] }] });
    // Counted again, and now it is right
    await cash(t.id, { cashReceived: '20.00' }).expect(200);
    expect(await tripOf(t.id)).toMatchObject({ status: 'closed', stops: [{ payments: [{ status: 'confirmed' }] }] });
  });
});

describe('there is a problem (C-111)', () => {
  const start = async () => {
    const o = await s.order(await w.product('Problem', { batches: true }), 1);
    await w.as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(200);
    return o as { id: string; orderNumber: string };
  };
  const report = (id: string, reason: string, who = w.as.stock_manager) => who.post(`/api/v1/orders/${id}/problems`, { reason });
  const alerts = async (who: Client, id: string) =>
    ((await who.get('/api/v1/notifications?limit=100').expect(200)).body.items as Array<{ type: string; entityId: string; body: string }>).filter((n) => n.entityId === id && n.type.startsWith('order_problem'));

  it('alerts the manager once, not the owner, and the order continues', async () => {
    const o = await start();
    await report(o.id, '  ').expect(400);
    for (let i = 0; i < 2; i++) await report(o.id, 'Damaged').expect(200);
    const [alert, ...more] = await alerts(accepts, o.id);
    // The manager does this work now. The owner still has it on the home page.
    expect(await alerts(w.owner, o.id)).toEqual([]);
    expect((await w.owner.get('/api/v1/dashboard').expect(200)).body.todo[0].key).toBe('orderProblems');
    expect(more).toEqual([]);
    expect(alert!.body).toMatch(/: Damaged$/);

    await w.as.stock_manager.post(`/api/v1/orders/${o.id}/confirm-preparation`, { lines: suggested(await viewOf(o.id)) }).expect(200);
    const after = await orderOf(o.id);
    expect(after).toMatchObject({ status: 'ready', problems: [{ reason: 'Damaged', by: expect.any(String), solvedAt: null }] });
    // The pharmacy never sees it
    expect((await w.as.customer.get(`/api/v1/orders/${o.id}`).expect(200)).body).not.toHaveProperty('problems');
    const row = (await w.as.customer.get('/api/v1/orders?problem=1&limit=100').expect(200)).body.items[0];
    expect(row).not.toHaveProperty('hasProblem');
  });

  it('a manager solves it, the person who asked is told, and the log has both names', async () => {
    const o = await start();
    const problemId = (await report(o.id, 'Not found').expect(200)).body.problems[0].id;
    const solve = (who: Client, id = o.id) => who.post(`/api/v1/orders/${id}/problems/solve`, { problemId });
    await solve(w.as.sales).expect(403);
    await solve(accepts, (await start()).id).expect(404);
    for (let i = 0; i < 2; i++) expect((await solve(accepts).expect(200)).body.problems[0].solvedAt).not.toBeNull();
    expect((await alerts(w.as.stock_manager, o.id)).map((n) => n.type)).toEqual(['order_problem_solved']);
    const log = (await w.owner.get('/api/v1/activity?type=order&limit=100').expect(200)).body.items as Array<{ action: string; entityId: string; by: string }>;
    const mine = log.filter((x) => x.entityId === o.id && x.action.startsWith('order_problem'));
    expect(mine.map((x) => x.action).sort()).toEqual(['order_problem_reported', 'order_problem_solved']);
    expect(mine.find((x) => x.action === 'order_problem_solved')!.by).toBe('Accepts Samir');
    // The same problem again is a new one
    expect((await report(o.id, 'Not found').expect(200)).body.problems).toHaveLength(2);
  });

  it('without another manager, the owner gets it', async () => {
    const small = await newWorld(ownerDb, app);
    const o = await steps(small).order(await small.product('Small'), 1);
    // The only person with "Orders" is the one who reports
    await small.as.stock_manager.post(`/api/v1/orders/${o.id}/accept`, { prepare: true }).expect(200);
    await report(o.id, 'Damaged', small.as.stock_manager).expect(200);
    expect(await alerts(small.owner, o.id)).toHaveLength(1);
  });

  it('only the person who prepares the order can report', async () => {
    const o = await start();
    await report(o.id, 'Not mine', w.owner).expect(409);
    await report(o.id, 'Not mine', accepts).expect(403);
  });
});
