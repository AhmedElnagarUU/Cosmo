import request, { type Test } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { config, parseProxyCount } from '../src/core/config';
import { withTenant } from '../src/core/db';
import { logError } from '../src/core/log';
import { deleteEndedSessions } from '../src/jobs/expiry';
import { client, setup, uniquePhone, NEW_PASSWORD, ORIGIN } from './helpers';
import { newWorld, steps, type World } from './world';

// Holes found in the check against the OWASP Top 10 (docs/technical/05-owasp-review.md).
// Each test fails on the code from before that check.

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: World;
let s: ReturnType<typeof steps>;
let product: string;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
  s = steps(w);
  product = await w.product('Item', { stock: 500 });
});

describe('business rules under attack', () => {
  it('the same line sent twice in one return never gives the credit twice', async () => {
    const d = await s.delivered(product, 5);
    const line = { orderLineId: d.lineId, quantity: 5 };
    const r = await w.as.sales.post('/api/v1/returns', { orderId: d.orderId, reason: 'damaged', lines: [line, line] });
    expect(r.status).toBe(400);
    const one = await w.as.sales.post('/api/v1/returns', { orderId: d.orderId, reason: 'damaged', lines: [line] }).expect(201);
    expect(one.body.creditAmount).toBe('50.00');
  });

  it('a delivery person cannot read the trip of another one by sending an old idempotency key', async () => {
    const mine = await s.delivered(product, 1);
    const key = `key-${Date.now()}`;
    const pay = (c: World['as']['delivery'], stopId: string) =>
      c.post(`/api/v1/trip-stops/${stopId}/payments`, { method: 'cash', amount: '10.00' }).set('Idempotency-Key', key);
    await pay(w.as.delivery, mine.stopId).expect(201);
    // The same tap again still answers the same way
    await pay(w.as.delivery, mine.stopId).expect(201);

    const phone = uniquePhone();
    const e = (await w.owner.post('/api/v1/employees', { name: 'Driver 2', phone, roles: ['delivery'] }).expect(201)).body;
    const other = client(app);
    await other.post('/api/v1/auth/login', { loginCode: w.loginCode, phone, password: e.temporaryPassword }).expect(200);
    await other.post('/api/v1/auth/change-password', { currentPassword: e.temporaryPassword, newPassword: NEW_PASSWORD }).expect(200);
    await pay(other, mine.stopId).expect(404);
  });
});

describe('strange requests get a clear refusal, not a server error', () => {
  it('a Referer that is not an address', async () => {
    await request(app).post('/api/v1/auth/login').set('Referer', 'not an address').send({}).expect(403);
  });
  it('a broken path, an unknown text encoding, and an unknown compression', async () => {
    await w.owner.get('/api/v1/products/%ZZ').expect(400);
    await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).set('Content-Type', 'application/json; charset=bad').send('{}').expect(415);
    await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).set('Content-Type', 'application/json').set('Content-Encoding', 'bad').send('{}').expect(415);
  });
});

describe('one person cannot stop the server for everyone', () => {
  it('a huge list of bad rows is refused before it is checked row by row', async () => {
    const started = Date.now();
    const r = await w.as.stock_manager.post('/api/v1/products/import', { mode: 'add', createMissingLists: false, skipBadRows: true, rows: Array(1_000_000).fill({}) });
    expect(r.status).toBe(400);
    expect(r.body.error.details.fields).toEqual({ _: 'too_many_values' });
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('sessions and passwords', () => {
  it('a stolen session cannot be used to guess the password without end', async () => {
    config.isTest = false;
    const quiet = [vi.spyOn(console, 'error').mockReturnValue(), vi.spyOn(console, 'warn').mockReturnValue()];
    try {
      const limited = client(createApp(db));
      await limited.post('/api/v1/auth/login', { loginCode: w.loginCode, phone: w.phones.sales, password: NEW_PASSWORD }).expect(200);
      const guess = () => limited.post('/api/v1/auth/change-password', { currentPassword: 'wrong-guess', newPassword: 'another-password-1' });
      for (let i = 0; i < 10; i++) await guess().expect(409);
      await guess().expect(429);
      // The developer can see it, without the phone number or the password
      const line = JSON.parse(String(quiet[1]!.mock.lastCall?.[0])) as Record<string, unknown>;
      expect(line).toMatchObject({ security: 'too_many_requests', path: '/api/v1/auth/change-password', wholesalerId: w.wholesalerId });
      expect(JSON.stringify(quiet.map((q) => q.mock.calls))).not.toMatch(/wrong-guess|01\d{9}/);
    } finally {
      config.isTest = true;
      quiet.forEach((q) => q.mockRestore());
    }
  });

  it('sessions that ended are deleted, the others stay', async () => {
    const count = async () => Number((await db.selectFrom('sessions').select((eb) => eb.fn.countAll<string>().as('n')).where('wholesaler_id', '=', w.wholesalerId).executeTakeFirstOrThrow()).n);
    const before = await count();
    await client(app).post('/api/v1/auth/login', { loginCode: w.loginCode, phone: w.phones.accountant, password: NEW_PASSWORD }).expect(200);
    const last = await db.selectFrom('sessions').select('id').where('wholesaler_id', '=', w.wholesalerId).orderBy('created_at', 'desc').executeTakeFirstOrThrow();
    await db.updateTable('sessions').set({ expires_at: new Date(Date.now() - 1000) }).where('id', '=', last.id).execute();
    expect(await deleteEndedSessions(db)).toBeGreaterThanOrEqual(1);
    expect(await count()).toBe(before);
  });

  it('answers with private data are not kept by a shared cache', async () => {
    const r = await w.owner.get('/api/v1/customers').expect(200);
    expect(r.headers['cache-control']).toBe('private, no-cache');
  });
});

describe('login rules (C-108 to C-110)', () => {
  const change = (c: ReturnType<typeof client>, currentPassword: string, newPassword: string) => c.post('/api/v1/auth/change-password', { currentPassword, newPassword });
  const employee = async () => {
    const phone = uniquePhone();
    const e = (await w.owner.post('/api/v1/employees', { name: 'New', phone, roles: ['sales'] }).expect(201)).body;
    const c = client(app);
    const login = (password: string) => c.post('/api/v1/auth/login', { loginCode: w.loginCode, phone, password });
    return { phone, temporary: e.temporaryPassword as string, userId: e.employee.userId as string, c, login };
  };
  const setUser = (userId: string, values: { temporary_password_expires_at: Date }) =>
    withTenant(db, w.wholesalerId, (trx) => trx.updateTable('users').set(values).where('id', '=', userId).execute());

  it('a weak password is refused by the server too, with the phone number and the wholesaler code', async () => {
    const e = await employee();
    await e.login(e.temporary).expect(200);
    const refused = async (password: string) => (await change(e.c, e.temporary, password).expect(400)).body.error.details.fields.newPassword;
    expect(await refused('a1b2c3')).toBe('password_too_short');
    expect(await refused('12345678')).toBe('password_needs_mix');
    expect(await refused('Password123')).toBe('password_too_easy');
    expect(await refused(`my${e.phone}`)).toBe('password_too_easy');
    expect(await refused(`${w.loginCode}!`)).toBe('password_too_easy');
    await change(e.c, e.temporary, NEW_PASSWORD).expect(200);
  });

  it('a temporary password ends after 7 days, also for someone who is already logged in with it', async () => {
    const e = await employee();
    const row = await withTenant(db, w.wholesalerId, (trx) => trx.selectFrom('users').select('temporary_password_expires_at as at').where('id', '=', e.userId).executeTakeFirstOrThrow());
    expect(Math.round((new Date(row.at!).getTime() - Date.now()) / 3_600_000)).toBe(7 * 24);
    await e.login(e.temporary).expect(200);

    await setUser(e.userId, { temporary_password_expires_at: new Date(Date.now() - 1000) });
    await e.c.get('/api/v1/me').expect(401);
    // Only someone who knows the password learns that it has ended
    expect((await e.login('wrong-one-1').expect(401)).body.error.message).toContain('wrong');
    expect((await e.login(e.temporary).expect(401)).body.error.message).toContain('has ended');
    // A new one works, and the person's own password never ends
    const id = (await w.owner.get('/api/v1/employees').expect(200)).body.items.find((x: { phone: string }) => x.phone === e.phone).id;
    const fresh = (await w.owner.post(`/api/v1/employees/${id}/reset-password`).expect(200)).body.temporaryPassword;
    await e.login(fresh).expect(200);
    await change(e.c, fresh, NEW_PASSWORD).expect(200);
    await setUser(e.userId, { temporary_password_expires_at: new Date(Date.now() - 1000) });
    await e.login(NEW_PASSWORD).expect(200);
  });

  it('an employee who works every day logs in again after 7 days, a customer does not', async () => {
    const day = 86_400_000;
    const after = async (role: 'sales' | 'customer', days: number) => {
      const c = client(app);
      await c.post('/api/v1/auth/login', { loginCode: w.loginCode, phone: w.phones[role], password: NEW_PASSWORD }).expect(200);
      const last = await db.selectFrom('sessions').select('id').where('wholesaler_id', '=', w.wholesalerId).orderBy('created_at', 'desc').executeTakeFirstOrThrow();
      // Logged in some days ago, and used two minutes ago
      await db.updateTable('sessions').set({ created_at: new Date(Date.now() - days * day), last_used_at: new Date(Date.now() - 120_000) }).where('id', '=', last.id).execute();
      const first = await c.get('/api/v1/me');
      const s = await db.selectFrom('sessions').select('expires_at').where('id', '=', last.id).executeTakeFirstOrThrow();
      return { status: first.status, cookie: String(first.headers['set-cookie']), hours: (new Date(s.expires_at).getTime() - Date.now()) / 3_600_000, next: (await c.get('/api/v1/me')).status };
    };
    const second = await after('sales', 2);
    expect(Math.round(second.hours)).toBe(12);
    // The cookie in the browser is extended too. Before, it ended 12 hours after login, in the middle of the work
    expect(second.cookie).toMatch(/cosmo_session=.+Max-Age=43200/);
    expect(Math.round((await after('sales', 6.75)).hours)).toBe(6);
    expect((await after('sales', 7.01)).next).toBe(401);
    expect(Math.round((await after('customer', 60)).hours)).toBe(30 * 24);
  });
});

describe('a payment sent twice is saved once', () => {
  const today = '2026-12-01';
  // The same press twice at the same moment, once more later, and then with another amount
  const sendTwice = async (press: (amount: string) => Test, amount: string, other: string, ok: number) => {
    const key = `key-${Math.random().toString(36).slice(2)}`;
    const go = (a: string) => press(a).set('Idempotency-Key', key);
    const both = await Promise.all([go(amount), go(amount)]);
    expect(both.map((r) => r.status)).toEqual([ok, ok]);
    expect((await go(amount).expect(ok)).body).toEqual(both[0].body);
    const changed = await go(other).expect(409);
    expect(changed.body.error.details).toEqual({ saved: amount });
  };

  it('to a supplier', async () => {
    const supplierId = (await w.as.stock_manager.post('/api/v1/suppliers', { name: 'Twice' }).expect(201)).body.id;
    await sendTwice((amount) => w.as.accountant.post('/api/v1/supplier-payments', { supplierId, amount, method: 'cash', paidOn: today }), '5.00', '6.00', 201);
    expect((await w.owner.get(`/api/v1/suppliers/${supplierId}`).expect(200)).body.paid).toBe('5.00');
  });

  it('in the office, and as money back', async () => {
    const d = await s.delivered(product, 5);
    const invoiceId = (await w.owner.get('/api/v1/invoices?limit=100').expect(200)).body.items.find((i: { total: string; remaining: string }) => i.remaining === '50.00').id;
    await sendTwice((amount) => w.as.accountant.post('/api/v1/payments', { invoiceId, amount, method: 'cash', paidOn: today }), '20.00', '21.00', 201);
    expect((await w.owner.get(`/api/v1/invoices/${invoiceId}`).expect(200)).body).toMatchObject({ orderId: d.orderId, confirmedPaid: '20.00' });

    await w.as.accountant.post('/api/v1/payments', { invoiceId, amount: '30.00', method: 'cash', paidOn: today }).expect(201);
    const r = (await w.as.sales.post('/api/v1/returns', { orderId: d.orderId, reason: 'damaged', lines: [{ orderLineId: d.lineId, quantity: 2 }] }).expect(201)).body;
    await w.as.stock_manager.post(`/api/v1/returns/${r.id}/check`, { lines: [{ lineId: r.lines[0].id, condition: 'damaged' }] }).expect(200);
    await w.as.accountant.post(`/api/v1/returns/${r.id}/left-over`, { choice: 'refund' }).expect(200);
    await sendTwice((amount) => w.as.accountant.post(`/api/v1/returns/${r.id}/refund`, { amount, method: 'cash', refundedOn: today }), '7.00', '8.00', 200);
    expect((await w.owner.get(`/api/v1/returns/${r.id}`).expect(200)).body.refunded).toBe('7.00');
  });

  it('at the door', async () => {
    const d = await s.delivered(product, 5);
    await sendTwice((amount) => w.as.delivery.post(`/api/v1/trip-stops/${d.stopId}/payments`, { method: 'cash', amount }), '20.00', '25.00', 201);
  });
});

describe('settings and logs', () => {
  it('the number of proxies is a small whole number, and 1 when it is empty', () => {
    expect([undefined, '', '0', '2'].map(parseProxyCount)).toEqual([1, 1, 0, 2]);
    for (const wrong of ['true', '-1', '1.5', '99']) expect(() => parseProxyCount(wrong)).toThrow('TRUST_PROXY');
  });

  it('a database error is logged without the row it happened on', () => {
    const quiet = vi.spyOn(console, 'error').mockReturnValue();
    logError('Request failed', Object.assign(new Error('violates check constraint'), { code: '23514', table: 'users', detail: 'Failing row contains (01012345678)' }));
    const written = JSON.stringify(quiet.mock.calls);
    quiet.mockRestore();
    expect(written).toContain('23514');
    expect(written).not.toContain('01012345678');
  });
});
