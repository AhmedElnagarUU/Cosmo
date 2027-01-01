import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { config, parseProxyCount } from '../src/core/config';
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
