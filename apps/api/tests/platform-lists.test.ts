import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newWholesaler, ORIGIN, setup, uniquePhone, type Client } from './helpers';
import { createApp } from '../src/app';
import { withPlatform, withTenant } from '../src/core/db';
import { localStorage, setStorage } from '../src/core/storage';
import { createPlatformAdmin } from '../src/modules/platform/platform.auth';
import { codeForStep, stepAt } from '../src/modules/platform/totp';

// The panel's lists and the product suggestions (docs/sub-plans/15-product-suggestions.md, C-105 to C-107)
const { db, ownerDb } = setup();
const KEY = randomBytes(32);
const app = createApp(db, null, KEY);
const P = '/api/v1/platform';
let dir: string;
let admin: Client;
let a: Awaited<ReturnType<typeof newWholesaler>>;
let b: Awaited<ReturnType<typeof newWholesaler>>;
const mark = `z${Date.now()}`;

const unbase32 = (s: string) => {
  const bits = [...s].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
};
const picture = (color: string) => sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).png().toBuffer();
const putImage = (c: Client, url: string, file: Buffer) =>
  c.agent.put(url).set('Origin', ORIGIN).set('Accept-Language', 'en').attach('image', file, { filename: 'a.png', contentType: 'image/png' });
const bytesOf = async (c: Client, url: string) => Buffer.from((await c.get(url).buffer(true).parse((res, done) => {
  const parts: Buffer[] = [];
  res.on('data', (x: Buffer) => parts.push(x));
  res.on('end', () => done(null, Buffer.concat(parts)));
}).expect(200)).body as Buffer);

let brand = 0;
async function addProduct(w: typeof a, over: object) {
  brand += 1;
  const br = await w.owner.post('/api/v1/brands', { nameAr: `ماركة ${brand}`, nameEn: `Brand ${brand}` }).expect(201);
  const cat = await w.owner.post('/api/v1/categories', { nameAr: `قسم ${brand}`, nameEn: `Category ${brand}` }).expect(201);
  const r = await w.owner.post('/api/v1/products', {
    productType: 'cosmetic', brandId: br.body.id, categoryId: cat.body.id, unit: 'box', packSize: '1', trackBatches: false, cosmetic: {}, costPrice: '91.23', sellingPrice: '98.76', ...over,
  });
  if (r.status !== 201 && r.status !== 409) console.log(JSON.stringify(r.body));
  return r;
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'cosmo-suggestions-'));
  setStorage(localStorage(dir));
  const made = await createPlatformAdmin(ownerDb, KEY, { email: `lists-${mark}@example.com`, name: 'Lists' });
  admin = client(app);
  await admin.post(`${P}/login`, { email: made.email, password: made.temporaryPassword, code: codeForStep(unbase32(made.secret), stepAt(new Date())) }).expect(200);
  await admin.post(`${P}/change-password`, { currentPassword: made.temporaryPassword, newPassword: 'platform-password-1' }).expect(200);
  a = await newWholesaler(ownerDb, app);
  b = await newWholesaler(ownerDb, app);
});
afterAll(async () => {
  setStorage(null);
  await rm(dir, { recursive: true, force: true });
  await db.destroy();
  await ownerDb.destroy();
});

describe('suggestions', () => {
  it('gives each wholesaler its own copy of the name and photo, and nothing shared changes it', async () => {
    const names = { nameAr: `كريم ${mark}`, nameEn: `Cream ${mark}` };
    const { id } = (await admin.post(`${P}/suggestions`, names).expect(201)).body;
    await admin.post(`${P}/suggestions`, { nameAr: 'x', nameEn: `  CREAM ${mark}` }).expect(409);
    const photo = (await putImage(admin, `${P}/suggestions/${id}/image`, await picture('#c00')).expect(200)).body;

    const found = (await a.owner.get(`/api/v1/product-suggestions?q=${mark}`).expect(200)).body.items;
    expect(found).toEqual([{ id, ...names, imageUrl: photo.imageUrl, thumbUrl: photo.thumbUrl }]);

    const pa = (await addProduct(a, { ...names, suggestionId: id, barcode: '111' + mark.slice(-6) }).then((r) => (expect(r.status).toBe(201), r))).body;
    const pb = (await addProduct(b, { ...names, nameEn: 'My own name', suggestionId: id }).then((r) => (expect(r.status).toBe(201), r))).body;
    const da = (await a.owner.get(`/api/v1/products/${pa.id}`)).body;
    const dbb = (await b.owner.get(`/api/v1/products/${pb.id}`)).body;
    expect(da.imageUrl).toContain(a.wholesalerId);
    expect(new Set([da.imageUrl, dbb.imageUrl, photo.imageUrl]).size).toBe(3);
    expect(dbb.barcode).toBeNull();

    // A changes its photo, the platform changes the suggestion: B's copy stays exactly the same
    const before = await bytesOf(b.owner, dbb.imageUrl);
    await putImage(a.owner, `/api/v1/products/${pa.id}/image`, await picture('#0c0')).expect(200);
    await bytesOf(admin, photo.imageUrl); // the suggestion's photo is still there
    await putImage(admin, `${P}/suggestions/${id}/image`, await picture('#00c')).expect(200);
    await admin.get(photo.imageUrl).expect(404);
    expect((await bytesOf(b.owner, dbb.imageUrl)).equals(before)).toBe(true);

    const mine = (await admin.get(`${P}/suggestions?q=${mark}`).expect(200)).body;
    expect(mine.items).toMatchObject([{ id, usedBy: 2, isActive: true }]);
    expect((await admin.get(`${P}/products?suggestionId=${id}`)).body.total).toBe(2);

    await admin.patch(`${P}/suggestions/${id}`, { isActive: false }).expect(200);
    expect((await a.owner.get(`/api/v1/product-suggestions?q=${mark}`)).body.items).toEqual([]);
    expect((await addProduct(a, { nameAr: 'q', nameEn: 'q', suggestionId: id })).status).toBe(409);
  });

  it('gives a product without a photo when the suggestion has none', async () => {
    const names = { nameAr: `شامبو ${mark}`, nameEn: `Shampoo ${mark}` };
    const { id } = (await admin.post(`${P}/suggestions`, names).expect(201)).body;
    const p = (await addProduct(a, { ...names, suggestionId: id })).body;
    expect((await a.owner.get(`/api/v1/products/${p.id}`)).body).toMatchObject({ ...names, imageUrl: null });
    expect((await admin.get(`${P}/suggestions?q=${mark}&image=missing`)).body.items.map((s: { id: string }) => s.id)).toEqual([id]);
  });
});

describe('lists', () => {
  it('shows pharmacies and products of one or all wholesalers, without prices', async () => {
    const add = (w: typeof a, name: string) =>
      w.owner.post('/api/v1/customers', { businessName: `${name} ${mark}`, contactPerson: 'Mona', phone: uniquePhone(), address: 'Cairo' }).expect(201);
    await add(a, 'First');
    await add(b, 'Second');
    expect((await admin.get(`${P}/customers?q=${mark}`).expect(200)).body.total).toBe(2);
    const onlyA = (await admin.get(`${P}/customers?wholesalerId=${a.wholesalerId}`)).body;
    expect(onlyA.items).toMatchObject([{ businessName: `First ${mark}`, wholesaler: { id: a.wholesalerId } }]);

    const products = await admin.get(`${P}/products?wholesalerId=${a.wholesalerId}`).expect(200);
    expect(products.body.total).toBeGreaterThan(0);
    expect(JSON.stringify(products.body)).not.toMatch(/price|91\.23|98\.76/i);
    await admin.get(`${P}/customers?wholesalerId=nonsense`).expect(404);

    const s = (await admin.get(`${P}/summary`).expect(200)).body;
    expect(s.active).toBeGreaterThanOrEqual(2);
    expect(s.suggestionsWithoutImage).toBeGreaterThanOrEqual(1);
  });

  it('changes the name, phone, and address of a wholesaler', async () => {
    const r = await admin.patch(`${P}/wholesalers/${a.wholesalerId}`, { name: 'New name', phone: '0223456789', address: '' }).expect(200);
    expect(r.body).toMatchObject({ name: 'New name', phone: '0223456789', address: null });
  });
});

describe('locks', () => {
  it('keeps wholesalers out of the panel and suggestions out of their hands', async () => {
    for (const path of ['summary', 'customers', 'products', 'suggestions']) await a.owner.get(`${P}/${path}`).expect(401);
    await client(app).get('/api/v1/product-suggestions').expect(401);
    await expect(
      withTenant(db, a.wholesalerId, (trx) => trx.insertInto('product_suggestions').values({ name_ar: 'x', name_en: 'x', search_text: 'x', name_key: 'x' }).execute()),
    ).rejects.toThrow(/row-level security/);
  });

  it('lets the panel read customers and products, but not change them or read anything else', async () => {
    const r = await withPlatform(db, async (trx) => ({
      products: (await trx.selectFrom('products').select('id').execute()).length,
      changed: Number((await trx.updateTable('products').set({ name_en: 'hacked' }).executeTakeFirst()).numUpdatedRows),
      orders: (await trx.selectFrom('orders').select('id').execute()).length,
      users: (await trx.selectFrom('users').select('id').execute()).length,
    }));
    expect(r.products).toBeGreaterThan(0);
    expect(r).toMatchObject({ changed: 0, orders: 0, users: 0 });
  });
});
