import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JOBS, ORIGIN, firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';
import { localStorage, r2Storage, setStorage } from '../src/core/storage';

// Product photos (docs/workflows/14-product-images.md, C-104, A-34 to A-38)
const { db, ownerDb, app } = setup();
let dir: string;
let w: Awaited<ReturnType<typeof newWholesaler>>;
let keeper: Client;
let sales: Client;
let pharmacy: Client;
let product: string;

async function png(width = 2000, height = 1500) {
  return sharp({ create: { width, height, channels: 3, background: { r: 37, g: 99, b: 235 } } })
    .withMetadata({ exif: { IFD0: { Copyright: 'secret-camera-owner' } } })
    .jpeg()
    .toBuffer();
}
function put(c: Client, id: string, file: Buffer, contentType = 'image/jpeg', filename = 'pack.jpg') {
  return c.agent.put(`/api/v1/products/${id}/image`).set('Origin', ORIGIN).set('Accept-Language', 'en').attach('image', file, { filename, contentType });
}
async function files() {
  const out: string[] = [];
  async function walk(d: string) {
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (e.isDirectory()) await walk(path.join(d, e.name));
      else out.push(path.relative(dir, path.join(d, e.name)));
    }
  }
  await walk(dir);
  return out.sort();
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'cosmo-images-'));
  setStorage(localStorage(dir));
  w = await newWholesaler(ownerDb, app);
  const employee = async (role: string) => {
    const phone = uniquePhone();
    const r = await w.owner.post('/api/v1/employees', { name: `${role} ${phone}`, phone, boxes: JOBS[role] });
    return firstLogin(app, w.loginCode, phone, r.body.temporaryPassword);
  };
  keeper = await employee('stock_manager');
  sales = await employee('sales');
  const c = await w.owner.post('/api/v1/customers', { businessName: 'Pharmacy', contactPerson: 'X', phone: uniquePhone(), address: 'Y' });
  pharmacy = await firstLogin(app, w.loginCode, c.body.firstLogin.phone, c.body.firstLogin.temporaryPassword);
  const brandId = (await keeper.post('/api/v1/brands', { nameAr: 'ب', nameEn: 'B' })).body.id;
  const categoryId = (await keeper.post('/api/v1/categories', { nameAr: 'ف', nameEn: 'C' })).body.id;
  product = (
    await keeper.post('/api/v1/products', { productType: 'cosmetic', brandId, categoryId, unit: 'piece', packSize: '1', costPrice: '7.00', sellingPrice: '10.00', cosmetic: {}, nameAr: 'كريم', nameEn: 'Cream', trackBatches: false })
  ).body.id;
});

afterAll(async () => {
  setStorage(null);
  await rm(dir, { recursive: true, force: true });
  await db.destroy();
  await ownerDb.destroy();
});

describe('adding a photo', () => {
  it('re-saves it as two small WebP files without metadata, and every viewer gets the addresses', async () => {
    const before = (await keeper.get(`/api/v1/products/${product}`)).body;
    expect(before).toMatchObject({ imageUrl: null, thumbUrl: null });

    const res = await put(keeper, product, await png()).expect(200);
    expect(res.body.imageUrl).toMatch(new RegExp(`^/api/v1/media/${w.wholesalerId}/products/${product}/[0-9a-f-]+\\.webp$`));
    expect(res.body.thumbUrl).toBe(res.body.imageUrl.replace('.webp', '-thumb.webp'));

    const saved = await files();
    expect(saved).toHaveLength(2);
    const full = await sharp(path.join(dir, saved.find((f) => !f.includes('-thumb'))!)).metadata();
    const thumb = await sharp(path.join(dir, saved.find((f) => f.includes('-thumb'))!)).metadata();
    expect([full.format, full.width, full.height]).toEqual(['webp', 1200, 900]);
    expect([thumb.format, thumb.width, thumb.height]).toEqual(['webp', 320, 240]);
    expect(full.exif).toBeUndefined();

    // The pharmacy sees it in the catalog list and on the product page
    const list = (await pharmacy.get('/api/v1/products')).body.items;
    expect(list.find((p: { id: string }) => p.id === product)).toMatchObject({ imageUrl: res.body.imageUrl, thumbUrl: res.body.thumbUrl });
    expect((await pharmacy.get(`/api/v1/products/${product}`)).body.imageUrl).toBe(res.body.imageUrl);

    // The local media route serves it, with a long cache
    const served = await request(app).get(res.body.thumbUrl).expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toContain('immutable');

    const log = (await w.owner.get('/api/v1/activity')).body.items;
    expect(log.map((l: { action: string }) => l.action)).toContain('product_image_added');
  });

  it('does not make small photos bigger', async () => {
    const res = await put(keeper, product, await png(200, 100)).expect(200);
    const meta = await sharp(path.join(dir, res.body.imageUrl.replace('/api/v1/media/', ''))).metadata();
    expect([meta.width, meta.height]).toEqual([200, 100]);
  });
});

describe('replacing and removing (A-38)', () => {
  it('replacing deletes the old files, removing deletes the last ones', async () => {
    const first = (await put(keeper, product, await png())).body;
    const second = (await put(w.owner, product, await png(800, 800)).expect(200)).body;
    expect(second.imageUrl).not.toBe(first.imageUrl);
    const saved = await files();
    expect(saved).toHaveLength(2);
    expect(saved.every((f) => second.imageUrl.includes(f.replace('-thumb', '')) || second.thumbUrl.endsWith(f))).toBe(true);

    const removed = (await keeper.del(`/api/v1/products/${product}/image`).expect(200)).body;
    expect(removed).toMatchObject({ imageUrl: null, thumbUrl: null });
    expect(await files()).toEqual([]);
    // Removing again changes nothing
    await keeper.del(`/api/v1/products/${product}/image`).expect(200);
  });
});

describe('refused uploads save nothing', () => {
  it('refuses other file types, fake images, big files, and a missing file', async () => {
    const bad = await put(keeper, product, Buffer.from('%PDF-1.4 not a picture'), 'application/pdf', 'x.pdf').expect(400);
    expect(bad.body.error.details.fields.image).toBe('image_type');

    const fake = await put(keeper, product, Buffer.from('<script>alert(1)</script>'), 'image/png', 'x.png').expect(400);
    expect(fake.body.error.details.fields.image).toBe('not_an_image');

    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
    expect((await put(keeper, product, gif, 'image/png', 'x.png').expect(400)).body.error.details.fields.image).toBe('image_type');

    const big = Buffer.concat([await png(10, 10), Buffer.alloc(10 * 1024 * 1024)]);
    expect((await put(keeper, product, big).expect(400)).body.error.details.fields.image).toBe('image_too_big');

    const none = await keeper.agent.put(`/api/v1/products/${product}/image`).set('Origin', ORIGIN).expect(400);
    expect(none.body.error.details.fields.image).toBe('image_missing');

    expect(await files()).toEqual([]);
  });
});

describe('who can change a photo (A-35)', () => {
  it('only the owner and the stock manager, only on their own products, only from our website', async () => {
    await put(sales, product, await png(10, 10)).expect(403);
    await put(pharmacy, product, await png(10, 10)).expect(403);
    await sales.del(`/api/v1/products/${product}/image`).expect(403);

    const other = await newWholesaler(ownerDb, app);
    await put(other.owner, product, await png(10, 10)).expect(404);
    await other.owner.del(`/api/v1/products/${product}/image`).expect(404);

    await keeper.agent.put(`/api/v1/products/${product}/image`).set('Origin', 'https://evil.example').attach('image', await png(10, 10), 'a.jpg').expect(403);
    expect(await files()).toEqual([]);
  });
});

describe('the R2 driver (C-104)', () => {
  it('saves with the right bucket, type, and cache, deletes both sizes, and builds public addresses', async () => {
    const env = { R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'key', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'cosmo-test', R2_PUBLIC_URL: 'https://images.example.com/' };
    Object.assign(process.env, env);
    const sent: Array<{ name: string; input: Record<string, unknown> }> = [];
    const spy = vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (cmd: { constructor: { name: string }; input: unknown }) => {
      sent.push({ name: cmd.constructor.name, input: cmd.input as Record<string, unknown> });
      return {};
    });
    try {
      const s = r2Storage();
      const key = `${w.wholesalerId}/products/${product}/abc-123.webp`;
      await s.put(key, Buffer.from('x'), 'image/webp');
      await s.remove([key, key.replace('.webp', '-thumb.webp')]);
      expect(s.publicUrl(key)).toBe(`https://images.example.com/${key}`);
      expect(sent[0]).toMatchObject({ name: 'PutObjectCommand', input: { Bucket: 'cosmo-test', Key: key, ContentType: 'image/webp', CacheControl: 'public, max-age=31536000, immutable' } });
      expect(sent[1]).toMatchObject({ name: 'DeleteObjectsCommand', input: { Bucket: 'cosmo-test', Delete: { Objects: [{ Key: key }, { Key: key.replace('.webp', '-thumb.webp') }] } } });
      // A key from anywhere else is refused before anything is sent
      await expect(s.put('../../etc/passwd', Buffer.from('x'), 'image/webp')).rejects.toThrow('Invalid storage key');
      expect(sent).toHaveLength(2);
    } finally {
      spy.mockRestore();
      for (const k of Object.keys(env)) delete process.env[k];
    }
    expect(() => r2Storage()).toThrow('R2_BUCKET');
  });
});
