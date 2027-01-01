import { randomBytes } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { loginCodeProblem } from '@cosmo/shared';
import { BOXES } from '@cosmo/shared';
import { JOBS, client, firstLogin, NEW_PASSWORD, newWholesaler, setup, uniquePhone, type Client } from './helpers';
import { createApp } from '../src/app';
import { parsePlatformKey } from '../src/core/config';
import { withPlatform, withTenant } from '../src/core/db';
import { createPlatformAdmin, resetPlatformAdmin } from '../src/modules/platform/platform.auth';
import { createWholesaler } from '../src/modules/platform/platform.service';
import { base32, codeForStep, decryptSecret, encryptSecret, matchCode, otpauthUri, stepAt } from '../src/modules/platform/totp';

const { db, ownerDb } = setup();
const KEY = randomBytes(32);
const app = createApp(db, null, KEY);
const P = '/api/v1/platform';
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

const PASSWORD = 'platform-password-1';
const unbase32 = (s: string) => {
  const bits = [...s].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
};

interface Admin {
  email: string;
  secret: Buffer;
  temporaryPassword: string;
  password: string;
}
let n = 0;
async function newAdmin(): Promise<Admin> {
  n += 1;
  const made = await createPlatformAdmin(ownerDb, KEY, { email: `Admin${n}-${Date.now()}@Example.com`, name: 'Admin ' + n });
  return { email: made.email, secret: unbase32(made.secret), temporaryPassword: made.temporaryPassword, password: made.temporaryPassword };
}
const codeOf = (a: Admin, plus = 0) => codeForStep(a.secret, stepAt(new Date()) + plus);
// Lets the next login use the current code again, without waiting 30 seconds
const forgetUsedCode = (a: Admin) =>
  withPlatform(ownerDb, (trx) => trx.updateTable('platform_admins').set({ totp_last_step: 0 }).where('email', '=', a.email).execute());
const tryLogin = (c: Client, a: Admin, over: object = {}) => c.post(`${P}/login`, { email: a.email, password: a.password, code: codeOf(a), ...over });

async function loggedIn(a?: Admin) {
  const admin = a ?? (await newAdmin());
  const c = client(app);
  await tryLogin(c, admin).expect(200);
  if (admin.password === admin.temporaryPassword) {
    await c.post(`${P}/change-password`, { currentPassword: admin.password, newPassword: PASSWORD }).expect(200);
    admin.password = PASSWORD;
  }
  return { c, admin };
}
const newCode = () => `plat-${Date.now() % 1000000}-${(n += 1)}`;
const cookieOf = (res: { headers: Record<string, unknown> }) => ((res.headers['set-cookie'] as string[] | undefined) ?? [])[0] ?? '';

describe('authenticator codes (RFC 6238)', () => {
  it('matches the SHA-1 test vectors of the standard', () => {
    const secret = Buffer.from('12345678901234567890');
    const vectors: Array<[number, string]> = [
      [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
      [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
    ];
    for (const [seconds, code] of vectors) {
      const step = stepAt(new Date(seconds * 1000));
      expect(codeForStep(secret, step, 8)).toBe(code);
      expect(codeForStep(secret, step)).toBe(code.slice(2));
    }
  });

  it('accepts one step before and after, and never a used step', () => {
    const secret = randomBytes(20);
    const at = new Date();
    const now = stepAt(at);
    for (const d of [-1, 0, 1]) expect(matchCode(secret, codeForStep(secret, now + d), at, 0)).toBe(now + d);
    for (const d of [-2, 2]) expect(matchCode(secret, codeForStep(secret, now + d), at, 0)).toBeNull();
    expect(matchCode(secret, codeForStep(secret, now), at, now)).toBeNull();
    expect(matchCode(secret, codeForStep(secret, now - 1), at, now)).toBeNull();
    expect(matchCode(secret, codeForStep(secret, now + 1), at, now)).toBe(now + 1);
  });

  it('writes the key the way authenticator apps read it', () => {
    expect(base32(Buffer.from('12345678901234567890'))).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(otpauthUri('a+b@x.com', Buffer.from('12345678901234567890'))).toBe(
      'otpauth://totp/Cosmo:a%2Bb%40x.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Cosmo&algorithm=SHA1&digits=6&period=30',
    );
  });

  it('encrypts the key for one admin only', () => {
    const secret = randomBytes(20);
    const stored = encryptSecret(KEY, 'admin-1', secret);
    expect(stored).not.toContain(secret.toString('base64'));
    expect(decryptSecret(KEY, 'admin-1', stored)).toEqual(secret);
    expect(() => decryptSecret(KEY, 'admin-2', stored)).toThrow();
    expect(() => decryptSecret(randomBytes(32), 'admin-1', stored)).toThrow();
  });
});

describe('turning the panel on', () => {
  it('answers 404 everywhere without PLATFORM_KEY', async () => {
    const off = client(createApp(db, null, null));
    const id = '00000000-0000-0000-0000-000000000000';
    for (const path of ['/me', '/wholesalers', `/wholesalers/${id}`, '/activity']) await off.get(P + path).expect(404);
    for (const path of ['/login', '/logout', '/change-password', '/wholesalers', `/wholesalers/${id}/deactivate`, `/wholesalers/${id}/activate`, `/wholesalers/${id}/reset-owner-password`]) {
      await off.post(P + path).expect(404);
    }
  });

  it('refuses a malformed key', () => {
    expect(parsePlatformKey(undefined)).toBeNull();
    expect(parsePlatformKey('')).toBeNull();
    expect(parsePlatformKey(KEY.toString('base64'))).toEqual(KEY);
    for (const bad of ['short', randomBytes(16).toString('base64'), randomBytes(33).toString('base64'), KEY.toString('base64') + '!', KEY.toString('hex')]) {
      expect(() => parsePlatformKey(bad)).toThrow(/PLATFORM_KEY must be 32 random bytes/);
    }
  });
});

describe('platform login', () => {
  let a: Admin;
  beforeEach(async () => {
    a = await newAdmin();
  });

  it('needs a new password first, then works', async () => {
    const c = client(app);
    const res = await tryLogin(c, a, { email: a.email.toUpperCase() });
    expect(res.status).toBe(200);
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/^cosmo_platform=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/platform;?/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await c.get(`${P}/me`)).body).toEqual({ name: expect.any(String), email: a.email, mustChangePassword: true });
    const blocked = await c.get(`${P}/wholesalers`);
    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await c.post(`${P}/change-password`, { currentPassword: a.password, newPassword: PASSWORD }).expect(200);
    await c.get(`${P}/wholesalers`).expect(200);
    await c.post(`${P}/logout`).expect(200);
    await c.get(`${P}/me`).expect(401);
  });

  it('gives the same answer whatever was wrong, also for a locked account', async () => {
    const c = client(app);
    const wrong = [
      await tryLogin(c, a, { email: 'nobody@example.com' }),
      await tryLogin(c, a, { password: 'wrong-password' }),
      await tryLogin(c, a, { code: codeOf(a, 5) }),
    ];
    for (let i = 0; i < 3; i++) wrong.push(await tryLogin(c, a, { password: 'wrong-password' }));
    // Locked after the 5th failure: even the right details are refused now
    wrong.push(await tryLogin(c, a));
    for (const r of wrong) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual(wrong[0]!.body);
    }
    // 15 minutes later it works again
    await withPlatform(ownerDb, (trx) => trx.updateTable('platform_admins').set({ locked_until: new Date(Date.now() - 1000) }).where('email', '=', a.email).execute());
    await tryLogin(c, a).expect(200);
    const locked = await withPlatform(ownerDb, (trx) => trx.selectFrom('platform_activity').select('id').where('action', '=', 'login_locked').execute());
    expect(locked.length).toBe(1);
  });

  it('refuses a used code, also with parallel requests', async () => {
    const code = codeOf(a);
    const results = await Promise.all([1, 2, 3, 4].map(() => tryLogin(client(app), a, { code })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 401)).toHaveLength(3);
    await tryLogin(client(app), a, { code }).expect(401);
  });

  it('refuses a request from another website', async () => {
    const res = await client(app).agent.post(`${P}/login`).set('Origin', 'https://evil.example').send({ email: a.email, password: a.password, code: codeOf(a) });
    expect(res.status).toBe(403);
  });

  it('takes about as long for an unknown email as for a wrong password', async () => {
    const c = client(app);
    const time = async (over: object) => {
      const start = performance.now();
      await tryLogin(c, a, over).expect(401);
      return performance.now() - start;
    };
    await time({ email: 'nobody@example.com' }); // prepares the dummy hash
    const unknown = Math.min(await time({ email: 'nobody@example.com' }), await time({ email: 'nobody@example.com' }));
    const wrong = Math.min(await time({ password: 'wrong-password' }), await time({ password: 'wrong-password' }));
    expect(unknown).toBeGreaterThan(wrong * 0.4);
  });

  it('ends the other sessions when the password changes', async () => {
    const first = await loggedIn(a);
    await forgetUsedCode(a);
    const second = await loggedIn(a);
    await first.c.get(`${P}/me`).expect(200);
    await second.c.post(`${P}/change-password`, { currentPassword: 'not-this', newPassword: 'another-password-2' }).expect(409);
    await second.c.post(`${P}/change-password`, { currentPassword: a.password, newPassword: 'another-password-2' }).expect(200);
    await first.c.get(`${P}/me`).expect(401);
    await second.c.get(`${P}/me`).expect(200);
  });

  it('ends after 1 hour without use, and after 12 hours in any case', async () => {
    const { c } = await loggedIn(a);
    const mine = sql<string>`(select id from platform_admins where email = ${a.email})`;
    const change = (values: { created_at?: Date; last_used_at?: Date; expires_at?: Date }) =>
      withPlatform(ownerDb, (trx) =>
        sql`update platform_sessions set ${sql.join(Object.entries(values).map(([k, v]) => sql`${sql.ref(k)} = ${v}`))} where admin_id = ${mine}`.execute(trx),
      );
    const hour = 60 * 60 * 1000;
    // Used 30 minutes ago: the hour starts again
    await change({ last_used_at: new Date(Date.now() - hour / 2), expires_at: new Date(Date.now() + hour / 2) });
    await c.get(`${P}/me`).expect(200);
    const s = await withPlatform(ownerDb, (trx) => trx.selectFrom('platform_sessions').select('expires_at').where('admin_id', '=', mine).executeTakeFirstOrThrow());
    expect(s.expires_at.getTime() - Date.now()).toBeGreaterThan(hour - 10_000);
    await change({ created_at: new Date(Date.now() - 12 * hour - 1000) });
    await c.get(`${P}/me`).expect(401);
    await change({ created_at: new Date(), expires_at: new Date(Date.now() - 1000) });
    await c.get(`${P}/me`).expect(401);
  });

  it('starts again after a reset from the server: new password, new key, no sessions', async () => {
    const { c } = await loggedIn(a);
    const made = await resetPlatformAdmin(ownerDb, KEY, a.email.toUpperCase());
    await c.get(`${P}/me`).expect(401);
    await forgetUsedCode(a);
    await tryLogin(client(app), a).expect(401);
    const fresh = { ...a, secret: unbase32(made.secret), password: made.temporaryPassword };
    const again = client(app);
    await tryLogin(again, fresh).expect(200);
    expect((await again.get(`${P}/me`)).body.mustChangePassword).toBe(true);
  });

  it('refuses two admins with one email', async () => {
    await expect(createPlatformAdmin(ownerDb, KEY, { email: a.email, name: 'Again' })).rejects.toThrow('already a platform admin');
    await expect(createPlatformAdmin(ownerDb, KEY, { email: 'not-an-email', name: 'X' })).rejects.toThrow('email is not valid');
  });
});

describe('platform sessions and wholesaler sessions never mix', () => {
  it('refuses owners, employees, and customers on platform routes, and platform admins on theirs', async () => {
    const w = await newWholesaler(ownerDb, app);
    const phone = uniquePhone();
    const customer = await w.owner.post('/api/v1/customers', { businessName: 'Pharmacy', contactPerson: 'Mona', phone, address: 'Cairo' }).expect(201);
    const pharmacy = await firstLogin(app, w.loginCode, phone, customer.body.firstLogin.temporaryPassword);
    const { c } = await loggedIn();

    for (const person of [w.owner, pharmacy, client(app)]) {
      await person.get(`${P}/me`).expect(401);
      await person.get(`${P}/wholesalers`).expect(401);
      await person.get(`${P}/wholesalers/${w.wholesalerId}`).expect(401);
      await person.post(`${P}/wholesalers/${w.wholesalerId}/deactivate`).expect(401);
      await person.get(`${P}/activity`).expect(401);
    }
    for (const path of ['/me', '/customers', '/orders', '/products', '/employees', '/settings', '/activity']) await c.get('/api/v1' + path).expect(401);

    // The code of one cookie sent under the name of the other
    const tenant = cookieOf(await client(app).post('/api/v1/auth/login', { loginCode: w.loginCode, phone: w.ownerPhone, password: NEW_PASSWORD })).split(';')[0]!.split('=')[1]!;
    await client(app).get(`${P}/me`).set('Cookie', `cosmo_platform=${tenant}`).expect(401);
    const a = await newAdmin();
    const platform = cookieOf(await tryLogin(client(app), a)).split(';')[0]!.split('=')[1]!;
    await client(app).get(`${P}/me`).set('Cookie', `cosmo_platform=${platform}`).expect(200);
    await client(app).get('/api/v1/me').set('Cookie', `cosmo_session=${platform}`).expect(401);
  });
});

describe('row level security (C-98)', () => {
  it('hides the platform tables from the app unless the platform setting is on', async () => {
    const { admin } = await loggedIn();
    const w = await newWholesaler(ownerDb, app);
    for (const table of ['platform_admins', 'platform_sessions', 'platform_activity'] as const) {
      expect(await db.selectFrom(table).select('id').execute()).toHaveLength(0);
      expect(await withTenant(db, w.wholesalerId, (trx) => trx.selectFrom(table).select('id').execute())).toHaveLength(0);
      expect((await withPlatform(db, (trx) => trx.selectFrom(table).select('id').execute())).length).toBeGreaterThan(0);
    }
    // The setting does not stay on the connection after the transaction
    expect(await db.selectFrom('platform_admins').select('id').execute()).toHaveLength(0);
    const changed = await db.updateTable('platform_admins').set({ failed_logins: 3 }).where('email', '=', admin.email).executeTakeFirst();
    expect(Number(changed.numUpdatedRows)).toBe(0);
    await expect(db.insertInto('platform_activity').values({ admin_id: null, action: 'x', wholesaler_id: null, details: undefined }).execute()).rejects.toThrow(/row-level security/);
  });

  it('lets only platform code write wholesalers, and only what it needs', async () => {
    const w = await newWholesaler(ownerDb, app);
    const stop = await withTenant(db, w.wholesalerId, (trx) => trx.updateTable('wholesalers').set({ is_active: false }).where('id', '=', w.wholesalerId).executeTakeFirst());
    expect(Number(stop.numUpdatedRows)).toBe(0);
    await expect(db.insertInto('wholesalers').values({ name: 'X', login_code: newCode() }).execute()).rejects.toThrow(/row-level security/);
    // Even platform code
    for (const run of [
      () => withPlatform(db, (trx) => trx.updateTable('wholesalers').set({ login_code: 'xxx' }).execute()),
      () => withPlatform(db, (trx) => trx.deleteFrom('wholesalers').execute()),
      () => withPlatform(db, (trx) => trx.updateTable('platform_activity').set({ action: 'x' }).execute()),
      () => withPlatform(db, (trx) => trx.deleteFrom('platform_activity').execute()),
      () => withPlatform(db, (trx) => trx.updateTable('platform_admins').set({ totp_secret: 'x' }).execute()),
      () => withPlatform(db, (trx) => trx.insertInto('platform_admins').values({ email: 'x@x.com', name: 'x', password_hash: 'x', totp_secret: 'x' }).execute()),
    ]) {
      await expect(run()).rejects.toThrow(/permission denied/);
    }
    // The platform setting alone opens nothing of a wholesaler
    expect(await withPlatform(db, (trx) => trx.selectFrom('users').select('id').execute())).toHaveLength(0);
    expect(await withPlatform(db, (trx) => trx.selectFrom('orders').select('id').execute())).toHaveLength(0);
  });
});

describe('adding a wholesaler', () => {
  const body = (over: object = {}) => ({ name: 'شركة النور', loginCode: newCode(), ownerName: 'أحمد', ownerPhone: uniquePhone(), ...over });

  it('creates it with an owner who can log in', async () => {
    const { c } = await loggedIn();
    const input = body();
    const res = await c.post(`${P}/wholesalers`, input);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: input.name, loginCode: input.loginCode, ownerPhone: input.ownerPhone });
    const owner = await firstLogin(app, input.loginCode, input.ownerPhone, res.body.temporaryPassword);
    expect((await owner.get('/api/v1/me')).body).toMatchObject({ isOwner: true, boxes: BOXES });
    const log = await c.get(`${P}/activity`).expect(200);
    expect(log.body.items[0]).toMatchObject({ action: 'wholesaler_created', by: expect.any(String), wholesaler: { id: res.body.wholesalerId, name: input.name } });
    expect(JSON.stringify(log.body)).not.toContain(res.body.temporaryPassword);
  });

  it('explains a taken, reserved, or wrong login code in both languages', async () => {
    const { c } = await loggedIn();
    const input = body();
    await c.post(`${P}/wholesalers`, input).expect(201);
    const taken = await c.post(`${P}/wholesalers`, body({ loginCode: input.loginCode.toUpperCase() }));
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ message: 'This login code is already used by another wholesaler', details: { field: 'loginCode' } });
    const arabic = await c.post(`${P}/wholesalers`, body({ loginCode: input.loginCode })).set('Accept-Language', 'ar');
    expect(arabic.body.error.message).toMatch(/مستخدم/);
    for (const code of ['app', 'platform', 'API', 'login', 'admin', 'www']) {
      const r = await c.post(`${P}/wholesalers`, body({ loginCode: code }));
      expect(r.status).toBe(400);
      expect(r.body.error.details.fields.loginCode).toBe('reserved_login_code');
    }
    for (const code of ['ab', '-abc', 'a b c', 'شركة']) {
      const r = await c.post(`${P}/wholesalers`, body({ loginCode: code }));
      expect(r.body.error.details.fields.loginCode).toBe('invalid_login_code');
    }
    expect(loginCodeProblem('nour-pharma')).toBeNull();
    // The scripts print these
    await expect(createWholesaler(ownerDb, { ...body(), loginCode: 'admin' })).rejects.toThrow('reserved');
    await expect(createWholesaler(ownerDb, { ...body(), loginCode: input.loginCode })).rejects.toThrow('already used');
    await expect(createWholesaler(ownerDb, { ...body(), ownerPhone: '123' })).rejects.toThrow('not a valid Egyptian mobile number');
  });

  it('saves all of it or nothing', async () => {
    const input = body();
    // The last step fails: the admin does not exist, so the log row is refused
    await expect(createWholesaler(db, input, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/foreign key/);
    expect(await ownerDb.selectFrom('wholesalers').select('id').where('login_code', '=', input.loginCode).execute()).toHaveLength(0);
    const w = await createWholesaler(db, input);
    await firstLogin(app, w.loginCode, w.ownerPhone, w.temporaryPassword);
  });
});

describe('stopping and turning on', () => {
  it('logs everyone out, refuses login, keeps the data, and opens again', async () => {
    const { c } = await loggedIn();
    const w = await newWholesaler(ownerDb, app);
    const other = await newWholesaler(ownerDb, app);
    const phone = uniquePhone();
    const customer = await w.owner.post('/api/v1/customers', { businessName: 'Pharmacy', contactPerson: 'Mona', phone, address: 'Cairo' }).expect(201);
    const pharmacy = await firstLogin(app, w.loginCode, phone, customer.body.firstLogin.temporaryPassword);

    const stopped = await c.post(`${P}/wholesalers/${w.wholesalerId}/deactivate`).expect(200);
    expect(stopped.body.isActive).toBe(false);
    await c.post(`${P}/wholesalers/${w.wholesalerId}/deactivate`).expect(200); // pressed twice
    await w.owner.get('/api/v1/me').expect(401);
    await pharmacy.get('/api/v1/me').expect(401);
    await other.owner.get('/api/v1/me').expect(200);
    expect(await ownerDb.selectFrom('sessions').select('id').where('wholesaler_id', '=', w.wholesalerId).execute()).toHaveLength(0);
    const login = { loginCode: w.loginCode, phone: w.ownerPhone, password: NEW_PASSWORD };
    // C-107: a clear reason, not "wrong password"
    const refused = await client(app).post('/api/v1/auth/login', login).expect(403);
    expect(refused.body.error.message).toBe('This warehouse is not available now');

    const on = await c.post(`${P}/wholesalers/${w.wholesalerId}/activate`).expect(200);
    expect(on.body).toMatchObject({ isActive: true, totals: { customers: 1 } });
    await w.owner.get('/api/v1/me').expect(401); // the old session stays ended
    const again = client(app);
    await again.post('/api/v1/auth/login', login).expect(200);
    const seen = (await again.get('/api/v1/activity')).body.items.map((i: { action: string }) => i.action);
    expect(seen.filter((x: string) => x === 'wholesaler_stopped')).toHaveLength(1);
    expect(seen).toContain('wholesaler_activated');
    const log = (await c.get(`${P}/activity`)).body.items.filter((i: { wholesaler: { id: string } | null }) => i.wholesaler?.id === w.wholesalerId);
    expect(log.map((i: { action: string }) => i.action)).toEqual(['wholesaler_activated', 'wholesaler_stopped', 'wholesaler_created']);
    await c.post(`${P}/wholesalers/00000000-0000-0000-0000-000000000000/deactivate`).expect(404);
  });
});

describe('owner password', () => {
  it('sets a new one for an owner of that wholesaler only', async () => {
    const { c } = await loggedIn();
    const w = await newWholesaler(ownerDb, app);
    const other = await newWholesaler(ownerDb, app);
    const emp = await w.owner.post('/api/v1/employees', { name: 'Sara Samir', phone: uniquePhone(), boxes: JOBS.sales }).expect(201);
    const page = await c.get(`${P}/wholesalers/${w.wholesalerId}`).expect(200);
    expect(page.body.owner).toEqual({ id: expect.any(String), name: 'Owner', phone: w.ownerPhone });
    const ownerId = page.body.owner.id;

    const reset = await c.post(`${P}/wholesalers/${w.wholesalerId}/reset-owner-password`, { ownerId }).expect(200);
    expect(reset.body).toEqual({ loginCode: w.loginCode, phone: w.ownerPhone, temporaryPassword: expect.any(String) });
    await w.owner.get('/api/v1/me').expect(401);
    await client(app).post('/api/v1/auth/login', { loginCode: w.loginCode, phone: w.ownerPhone, password: NEW_PASSWORD }).expect(401);
    await firstLogin(app, w.loginCode, w.ownerPhone, reset.body.temporaryPassword);

    // Another wholesaler's owner, or an employee who is not an owner
    await c.post(`${P}/wholesalers/${other.wholesalerId}/reset-owner-password`, { ownerId }).expect(404);
    const employeeUser = await withTenant(ownerDb, w.wholesalerId, (trx) => trx.selectFrom('employees').select('user_id').where('id', '=', emp.body.employee.id).executeTakeFirstOrThrow());
    await c.post(`${P}/wholesalers/${w.wholesalerId}/reset-owner-password`, { ownerId: employeeUser.user_id }).expect(404);
    await c.post(`${P}/wholesalers/${w.wholesalerId}/reset-owner-password`, { ownerId: 'x' }).expect(400);
    const log = await c.get(`${P}/activity`);
    expect(log.body.items[0]).toMatchObject({ action: 'owner_password_reset', details: { owner: 'Owner' } });
    expect(JSON.stringify(log.body)).not.toContain(reset.body.temporaryPassword);
  });
});

describe('list and totals (C-99)', () => {
  // One order written directly: the totals only count it
  async function addOrder(w: { wholesalerId: string }, customerId: string, placedAt: Date) {
    await withTenant(ownerDb, w.wholesalerId, (trx) => sql`insert into orders (wholesaler_id, order_number, customer_id, placed_by, payment_choice, subtotal, total, placed_at)
      values (${w.wholesalerId}, ${'SECRET-' + Math.random()}, ${customerId}, (select user_id from customers where id = ${customerId}), 'on_arrival', 98765.43, 98765.43, ${placedAt})`.execute(trx));
  }

  it('counts each wholesaler on its own and shows nothing private', async () => {
    const { c } = await loggedIn();
    const mark = `tot${Date.now()}`;
    const make = async (suffix: string) => {
      const loginCode = `${mark}-${suffix}`;
      const ownerPhone = uniquePhone();
      const w = await createWholesaler(ownerDb, { name: `Totals ${suffix}`, loginCode, ownerName: 'Owner', ownerPhone });
      return { ...w, owner: await firstLogin(app, loginCode, ownerPhone, w.temporaryPassword) };
    };
    const one = await make('one');
    const two = await make('two');
    const addCustomer = async (w: typeof one, businessName: string, phone: string) =>
      (await w.owner.post('/api/v1/customers', { businessName, contactPerson: 'PrivateContact', phone, address: 'PrivateStreet' }).expect(201)).body.customer.id as string;
    const privatePhone = uniquePhone();
    const a = await addCustomer(one, 'PrivatePharmacyA', privatePhone);
    const b = await addCustomer(one, 'PrivatePharmacyB', uniquePhone());
    await addCustomer(two, 'PrivatePharmacyC', uniquePhone());
    await one.owner.post('/api/v1/employees', { name: 'Sara Samir', phone: uniquePhone(), boxes: JOBS.sales }).expect(201);
    await addOrder(one, a, new Date());
    await addOrder(one, a, new Date());
    await addOrder(one, b, new Date());
    await addOrder(one, b, new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)); // not this month

    const list = await c.get(`${P}/wholesalers?q=${mark}`).expect(200);
    expect(list.body).toMatchObject({ page: 1, limit: 20, total: 2 });
    const [second, first] = list.body.items; // newest first
    expect(first).toEqual({
      id: one.wholesalerId, name: 'Totals one', loginCode: one.loginCode, isActive: true, createdAt: expect.any(String), phone: null, address: null,
      totals: { customers: 2, employees: 2, ordersThisMonth: 3, lastActivityAt: expect.any(String) },
    });
    expect(second.totals).toMatchObject({ customers: 1, employees: 1, ordersThisMonth: 0 });

    const page = await c.get(`${P}/wholesalers/${one.wholesalerId}`).expect(200);
    expect(Object.keys(page.body).sort()).toEqual(['address', 'createdAt', 'id', 'isActive', 'loginCode', 'name', 'owner', 'phone', 'totals']);
    const log = await c.get(`${P}/activity`).expect(200);
    for (const text of [JSON.stringify(list.body), JSON.stringify(page.body), JSON.stringify(log.body)]) {
      for (const secret of ['Private', '98765', 'SECRET', privatePhone, 'price', 'password_hash', 'totp']) expect(text).not.toContain(secret);
    }
  });

  it('searches by name in different Arabic spellings and by code, filters, and pages', async () => {
    const { c } = await loggedIn();
    const mark = `find${Date.now()}`;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const w = await createWholesaler(ownerDb, { name: `أدوية الإسراء ${mark} ${i}`, loginCode: `${mark}-${i}`, ownerName: 'O', ownerPhone: uniquePhone() });
      ids.push(w.wholesalerId);
    }
    const find = async (query: string) => (await c.get(`${P}/wholesalers?${query}`).expect(200)).body;
    expect((await find(`q=${encodeURIComponent('ادويه الاسراء ' + mark.toUpperCase())}`)).total).toBe(3);
    expect((await find(`q=${mark}-1`)).items.map((w: { id: string }) => w.id)).toEqual([ids[1]]);
    expect((await find(`q=${encodeURIComponent(mark + '%')}`)).total).toBe(0);
    await c.post(`${P}/wholesalers/${ids[0]}/deactivate`).expect(200);
    expect((await find(`q=${mark}&status=active`)).total).toBe(2);
    expect((await find(`q=${mark}&status=stopped`)).items.map((w: { id: string }) => w.id)).toEqual([ids[0]]);
    const second = await find(`q=${mark}&limit=2&page=2`);
    expect(second.items.map((w: { id: string }) => w.id)).toEqual([ids[0]]);
    expect(second.total).toBe(3);
  });
});
