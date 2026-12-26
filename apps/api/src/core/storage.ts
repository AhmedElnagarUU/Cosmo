import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CopyObjectCommand, DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

// Where saved files (product photos) live (docs/sub-plans/14-product-images.md, C-104).
// "local" writes to a folder, for development and tests. "r2" writes to Cloudflare R2.
// Nothing outside this file knows which one is used.
export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  publicUrl(key: string): string;
  // Set only by the local driver: the folder the backend serves at /api/v1/media
  localDir?: string;
}

// Files never change once saved: every upload gets a new random name
const CACHE = 'public, max-age=31536000, immutable';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (needed when STORAGE_DRIVER=r2)`);
  return v;
}

// Keys come only from our own code, but are still checked so a path can never leave the folder
function safeKey(key: string): string {
  // <wholesaler>/products/<product>/<name>.webp, or suggestions/<suggestion>/<name>.webp
  if (!/^(?:[0-9a-f-]+\/products|suggestions)\/[0-9a-f-]+\/[0-9a-zA-Z_-]+\.webp$/.test(key)) throw new Error('Invalid storage key');
  return key;
}

export function localStorage(dir: string, urlPrefix = '/api/v1/media/'): Storage {
  return {
    async put(key, body) {
      const file = path.join(dir, safeKey(key));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async copy(from, to) {
      const file = path.join(dir, safeKey(to));
      await mkdir(path.dirname(file), { recursive: true });
      await copyFile(path.join(dir, safeKey(from)), file);
    },
    async remove(keys) {
      await Promise.all(keys.map((k) => rm(path.join(dir, safeKey(k)), { force: true })));
    },
    publicUrl: (key) => urlPrefix + key,
    localDir: dir,
  };
}

export function r2Storage(): Storage {
  const bucket = required('R2_BUCKET');
  const publicBase = required('R2_PUBLIC_URL').replace(/\/+$/, '');
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${required('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: required('R2_ACCESS_KEY_ID'), secretAccessKey: required('R2_SECRET_ACCESS_KEY') },
  });
  return {
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: safeKey(key), Body: body, ContentType: contentType, CacheControl: CACHE }));
    },
    async copy(from, to) {
      await client.send(new CopyObjectCommand({ Bucket: bucket, CopySource: `${bucket}/${safeKey(from)}`, Key: safeKey(to) }));
    },
    async remove(keys) {
      if (!keys.length) return;
      await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.map((k) => ({ Key: safeKey(k) })), Quiet: true } }));
    },
    publicUrl: (key) => `${publicBase}/${key}`,
  };
}

export const LOCAL_UPLOAD_DIR = path.resolve(process.env.LOCAL_UPLOAD_DIR ?? 'uploads');

let current: Storage | null = null;
export function storage(): Storage {
  if (!current) {
    const driver = process.env.STORAGE_DRIVER ?? 'local';
    if (driver === 'r2') current = r2Storage();
    else if (driver === 'local') current = localStorage(LOCAL_UPLOAD_DIR);
    else throw new Error(`Unknown STORAGE_DRIVER "${driver}". Use local or r2`);
  }
  return current;
}

// Tests swap in their own storage
export function setStorage(s: Storage | null) {
  current = s;
}
