import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { s3Storage, setStorage, storage } from '../src/core/storage';

// The driver for S3 services other than R2, such as Supabase Storage (docs/workflows/14-product-images.md)
const ENV = {
  S3_ENDPOINT: 'https://ref.storage.example.com/storage/v1/s3',
  S3_REGION: 'eu-west-1',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
  S3_BUCKET: 'cosmo-test',
  S3_PUBLIC_URL: 'https://ref.example.com/storage/v1/object/public/cosmo-test/',
};
const KEY = 'suggestions/abc-123/photo.webp';
const driverBefore = process.env.STORAGE_DRIVER;

afterEach(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
  if (driverBefore === undefined) delete process.env.STORAGE_DRIVER;
  else process.env.STORAGE_DRIVER = driverBefore;
  setStorage(null);
});

describe('the S3 driver', () => {
  it('sends the file to the endpoint, region, and bucket from the settings', async () => {
    const seen: Array<{ method?: string; url?: string; authorization?: string; type?: string }> = [];
    const server = createServer((req, res) => {
      seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization, type: req.headers['content-type'] });
      req.resume().on('end', () => res.end());
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const { port } = server.address() as AddressInfo;
      Object.assign(process.env, ENV, { S3_ENDPOINT: `http://127.0.0.1:${port}/storage/v1/s3` });
      await s3Storage().put(KEY, Buffer.from('x'), 'image/webp');
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'PUT', type: 'image/webp' });
    expect(seen[0]!.url).toMatch(new RegExp(`^/storage/v1/s3/cosmo-test/${KEY}(\\?|$)`));
    expect(seen[0]!.authorization).toContain('/eu-west-1/s3/aws4_request');
  });

  it('is chosen by STORAGE_DRIVER=s3 and builds public addresses', () => {
    Object.assign(process.env, ENV, { STORAGE_DRIVER: 's3' });
    setStorage(null);
    expect(storage().publicUrl(KEY)).toBe(`https://ref.example.com/storage/v1/object/public/cosmo-test/${KEY}`);
  });

  it('names the missing setting', () => {
    expect(() => s3Storage()).toThrow('Missing environment variable S3_BUCKET (needed when STORAGE_DRIVER=s3)');
  });
});
