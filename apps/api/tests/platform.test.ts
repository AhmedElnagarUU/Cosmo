import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import sharp from 'sharp';
import { withTenant } from '../src/core/db';
import { setUpPlatformAdmin } from '../src/modules/platform/admin-auth';
import { checkTotp, totpCode, totpStep } from '../src/modules/platform/totp';
import { ORIGIN, client, firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';

const { db, ownerDb, platformDb, app } = setup();
const P = '/api/v1/platform';
let admin: Client;
let account: Awaited<ReturnType<typeof setUpPlatformAdmin>>;
let a: Awaited<ReturnType<typeof newWholesaler>>;
let b: Awaited<ReturnType<typeof newWholesaler>>;
let png: Buffer;

const upload = (c: Client, url: string, body: Buffer, type = 'image/png') => c.agent.put(url).set('Origin', ORIGIN).set('Accept-Language', 'en').set('Content-Type', type).serialize((x: unknown) => x as string).send(body);

async function productBody(owner: Client, extra: object = {}) {
  const n = Math.random().toString(36).slice(2);
  const brand = await owner.post('/api/v1/brands', { nameAr: n, nameEn: n });
  const category = await owner.post('/api/v1/categories', { nameAr: n, nameEn: n, appliesTo: 'both' });
  return {
    productType: 'cosmetic', nameAr: 'منتج', nameEn: `Product ${n}`, barcode: null, brandId: brand.body.id, categoryId: category.body.id,
    unit: 'box', packSize: '1', costPrice: '77.77', sellingPrice: '90.00', trackBatches: false, cosmetic: {}, ...extra,
  };
}

beforeAll(async () => {
  account = await setUpPlatformAdmin(ownerDb, { email: 'Admin@Example.com', name: 'Admin' });
  admin = client(app);
  const login = await admin.post(`${P}/login`, { email: account.email, password: account.password, code: totpCode(account.secret) });
  expect(login.status).toBe(200);
  a = await newWholesaler(ownerDb, app);
  b = await newWholesaler(ownerDb, app);
  // Bigger than the saved size, with hidden data that must disappear
  png = await sharp({ create: { width: 1600, height: 800, channels: 3, background: '#0f766e' } }).withExif({ IFD0: { Copyright: 'hidden-text' } }).png().toBuffer();
});
afterAll(async () => {
  await Promise.all([db.destroy(), ownerDb.destroy(), platformDb.destroy()]);
});

describe('platform login', () => {
  it('makes the codes of RFC 6238', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(totpCode(secret, totpStep(59_000))).toBe('287082');
    expect(totpCode(secret, totpStep(1111111109_000))).toBe('081804');
    expect(checkTotp(secret, '287082', 0, 59_000)).toBe(1);
    expect(checkTotp(secret, '287082', 1, 59_000)).toBeNull();
  });

  it('needs the password and a code that was not used before', async () => {
    const c = client(app);
    const login = (password: string, code: string) => c.post(`${P}/login`, { email: account.email, password, code });
    expect((await login(account.password, totpCode(account.secret))).status).toBe(401); // used in beforeAll
    expect((await login('wrong-password', account.codes[0]!)).status).toBe(401);
    expect((await login(account.password, account.codes[0]!)).status).toBe(200);
    expect((await login(account.password, account.codes[0]!)).status).toBe(401);
  });

  it('locks after five wrong tries and ends at logout and after an hour', async () => {
    const x = await setUpPlatformAdmin(ownerDb, { email: 'x@example.com', name: 'X' });
    const c = client(app);
    const login = (password: string, code: string) => c.post(`${P}/login`, { email: x.email, password, code });
    expect((await login(x.password, x.codes[0]!)).status).toBe(200);
    expect((await c.post(`${P}/logout`)).status).toBe(200);
    expect((await c.get(`${P}/me`)).status).toBe(401);
    expect((await login(x.password, x.codes[1]!)).status).toBe(200);
    await sql`update platform_sessions set expires_at = now() - interval '1 second' where admin_id = (select id from platform_admins where email = ${x.email})`.execute(ownerDb);
    expect((await c.get(`${P}/me`)).status).toBe(401);
    for (let i = 0; i < 4; i++) expect((await login(x.password, '000000')).status).toBe(401);
    expect((await login(x.password, '000000')).status).toBe(429);
    expect((await login(x.password, x.codes[2]!)).status).toBe(429);
  });

  it('refuses everyone else', async () => {
    for (const path of ['/me', '/dashboard', '/wholesalers', '/pharmacies', '/products', '/suggestions', '/activity']) {
      expect((await client(app).get(P + path)).status).toBe(401);
      expect((await a.owner.get(P + path)).status).toBe(401);
    }
    expect((await admin.get('/api/v1/products')).status).toBe(401);
    expect((await admin.agent.post(`${P}/suggestions`).set('Origin', 'https://evil.example').send({ nameAr: 'x', nameEn: 'x' })).status).toBe(403);
  });
});

describe('database limits', () => {
  it('the panel cannot read costs, stock, or password hashes', async () => {
    for (const q of ['select cost_price from products', 'select * from product_stock', 'select password_hash from users', 'select * from orders']) {
      await expect(sql.raw(q).execute(platformDb)).rejects.toThrow(/permission denied/);
    }
  });
  it('the wholesaler side cannot read the panel or write shared suggestions', async () => {
    for (const q of ['select * from platform_admins', 'select * from platform_sessions', "update product_suggestions set name_en = 'x'"]) {
      await expect(sql.raw(q).execute(db)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('wholesalers and pharmacies', () => {
  it('creates, lists, edits, stops, and starts a wholesaler', async () => {
    const loginCode = `panel-${Date.now()}`;
    const phone = uniquePhone();
    const body = { name: 'Panel Pharma', loginCode, ownerName: 'Mona', ownerPhone: phone, phone: '0222', address: 'Cairo' };
    const made = await admin.post(`${P}/wholesalers`, body);
    expect(made.status).toBe(201);
    expect((await admin.post(`${P}/wholesalers`, body)).status).toBe(409);
    const owner = await firstLogin(app, loginCode, phone, made.body.firstLogin.temporaryPassword);
    const pharmacyPhone = uniquePhone();
    const customer = await owner.post('/api/v1/customers', { businessName: 'Nour Pharmacy', contactPerson: 'Nour', phone: pharmacyPhone, address: 'Giza' });
    expect(customer.status).toBe(201);

    const url = `${P}/wholesalers/${made.body.id}`;
    const one = await admin.get(url);
    expect(one.body).toMatchObject({ name: 'Panel Pharma', phone: '0222', address: 'Cairo', pharmacies: 1, products: 0, owners: [{ name: 'Mona' }] });
    const list = await admin.get(`${P}/wholesalers?q=${loginCode}`);
    expect(list.body).toMatchObject({ total: 1, items: [{ id: made.body.id, pharmacies: 1 }] });
    const pharmacies = await admin.get(`${P}/pharmacies?wholesalerId=${made.body.id}`);
    expect(pharmacies.body).toMatchObject({ total: 1, items: [{ businessName: 'Nour Pharmacy', wholesalerName: 'Panel Pharma' }] });
    expect((await admin.patch(url, { name: 'Panel 2' })).status).toBe(200);

    expect((await admin.post(`${url}/stop`)).status).toBe(200);
    expect((await owner.get('/api/v1/me')).status).toBe(401);
    const stopped = await client(app).post('/api/v1/auth/login', { loginCode, phone: pharmacyPhone, password: 'anything' });
    expect(stopped.status).toBe(403);
    expect(stopped.body.error.message).toBe('This warehouse is not available now');
    expect((await admin.post(`${url}/start`)).status).toBe(200);
    expect((await owner.get('/api/v1/me')).status).toBe(200);

    const reset = await admin.post(`${url}/owners/${one.body.owners[0].userId}/reset-password`);
    expect(reset.status).toBe(200);
    expect((await owner.get('/api/v1/me')).status).toBe(401);
    await firstLogin(app, loginCode, phone, reset.body.temporaryPassword);
    // An owner of another wholesaler is not found here
    expect((await admin.post(`${P}/wholesalers/${a.wholesalerId}/owners/${one.body.owners[0].userId}/reset-password`)).status).toBe(404);

    const activity = await admin.get(`${P}/activity?limit=100`);
    const actions = activity.body.items.map((x: { action: string }) => x.action);
    for (const x of ['wholesaler_created', 'wholesaler_changed', 'wholesaler_stopped', 'wholesaler_started', 'owner_password_reset']) expect(actions).toContain(x);
  });

  it('counts on the dashboard, and counts a pharmacy with two accounts once', async () => {
    const before = (await admin.get(`${P}/dashboard`)).body;
    const phone = uniquePhone();
    for (const w of [a, b]) expect((await w.owner.post('/api/v1/customers', { businessName: 'Same', contactPerson: 'S', phone, address: 'Giza' })).status).toBe(201);
    const after = (await admin.get(`${P}/dashboard`)).body;
    expect(after.pharmacies.total).toBe(before.pharmacies.total + 2);
    expect(after.pharmacies.unique).toBe(before.pharmacies.unique + 1);
    expect(after.wholesalers.total).toBe(after.wholesalers.active + after.wholesalers.stopped);
  });
});

describe('suggestions and images', () => {
  it('shares only the name and image, and keeps copies separate', async () => {
    const made = await admin.post(`${P}/suggestions`, { nameAr: 'بنادول', nameEn: 'Panadol' });
    expect(made.status).toBe(201);
    expect((await admin.post(`${P}/suggestions`, { nameAr: 'بنادول', nameEn: ' PANADOL ' })).status).toBe(409);
    const url = `${P}/suggestions/${made.body.id}`;
    const first = await upload(admin, `${url}/image`, png);
    expect(first.status).toBe(200);

    const found = await a.owner.get(`/api/v1/product-suggestions?q=${encodeURIComponent('بناد')}`);
    expect(found.body.items).toHaveLength(1);
    const item = found.body.items[0];
    expect(Object.keys(item).sort()).toEqual(['id', 'image', 'nameAr', 'nameEn']);

    const make = async (w: typeof a, barcode: string) => {
      const res = await w.owner.post('/api/v1/products', await productBody(w.owner, { nameEn: 'Panadol', nameAr: 'بنادول', suggestionId: item.id, barcode }));
      expect(res.status).toBe(201);
      return res.body;
    };
    const pa = await make(a, '111');
    const pb = await make(b, '222');
    expect(pa.image).toEqual(item.image);

    const file = await a.owner.get(pa.image.large);
    expect(file.headers['content-type']).toBe('image/webp');
    const meta = await sharp(file.body).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(['webp', 1000, 500, undefined]);
    expect((await sharp((await a.owner.get(pa.image.small)).body).metadata()).width).toBe(300);

    // The warehouse changes its own copy: nobody else is affected
    const own = await upload(a.owner, `/api/v1/products/${pa.id}/image`, png);
    expect(own.body.image).not.toEqual(item.image);
    expect((await b.owner.get(`/api/v1/products/${pb.id}`)).body.image).toEqual(item.image);
    expect((await b.owner.get(own.body.image.large)).status).toBe(404);
    expect((await client(app).get(own.body.image.large)).status).toBe(401);

    // The platform changes the suggestion: products already made keep their picture
    const second = await upload(admin, `${url}/image`, png);
    expect(second.body.image).not.toEqual(first.body.image);
    expect((await b.owner.get(pb.image.large)).status).toBe(200);

    const list = await admin.get(`${P}/suggestions?q=panadol`);
    expect(list.body.items[0].usedBy).toBe(2);
    const seen = await admin.get(`${P}/products?suggestionId=${item.id}`);
    expect(seen.body.total).toBe(2);
    expect(JSON.stringify(seen.body)).not.toContain('77.77');
    expect((await admin.get(seen.body.items[0].image.small)).status).toBe(200);

    // Hidden: no longer offered
    await admin.patch(url, { isActive: false });
    expect((await a.owner.get('/api/v1/product-suggestions?q=panadol')).body.items).toHaveLength(0);
    expect((await a.owner.post('/api/v1/products', await productBody(a.owner, { suggestionId: item.id }))).status).toBe(409);
  });

  it('a suggestion without an image gives a product without one, and removed pictures are cleaned up', async () => {
    const s = await admin.post(`${P}/suggestions`, { nameAr: 'كريم', nameEn: 'Plain cream' });
    const p = await a.owner.post('/api/v1/products', await productBody(a.owner, { suggestionId: s.body.id }));
    expect(p.body.image).toBeNull();
    const url = `/api/v1/products/${p.body.id}/image`;
    const one = await upload(a.owner, url, png);
    await upload(a.owner, url, png);
    expect((await a.owner.get(one.body.image.large)).status).toBe(404);
    expect((await a.owner.del(url)).status).toBe(200);
    expect((await a.owner.get(`/api/v1/products/${p.body.id}`)).body.image).toBeNull();
    const left = await withTenant(db, a.wholesalerId, (trx) => trx.selectFrom('images').select('id').where('wholesaler_id', '=', a.wholesalerId).execute());
    expect(left).toHaveLength(1); // the own picture from the test above
  });

  it('refuses files that are not images, other warehouses, and big files', async () => {
    const p = await a.owner.post('/api/v1/products', await productBody(a.owner));
    const url = `/api/v1/products/${p.body.id}/image`;
    expect((await upload(a.owner, url, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).status).toBe(409);
    expect((await upload(a.owner, url, png.subarray(0, 200))).status).toBe(409);
    expect((await upload(a.owner, url, png, 'text/html')).status).toBe(409);
    expect((await upload(a.owner, url, Buffer.alloc(11 * 1024 * 1024))).status).toBe(413);
    expect((await upload(b.owner, url, png)).status).toBe(404);
  });
});
