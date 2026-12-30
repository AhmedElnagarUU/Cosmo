import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CopyObjectCommand, DeleteObjectsCommand, PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';

// Where saved files (product photos) live (docs/workflows/14-product-images.md, C-104).
// "local" writes to a folder, for development and tests. "r2" writes to Cloudflare R2.
// "s3" writes to any other service that speaks the S3 protocol, such as Supabase Storage.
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

function required(name: string, driver: 'r2' | 's3'): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (needed when STORAGE_DRIVER=${driver})`);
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
  return bucketStorage(required('R2_BUCKET', 'r2'), required('R2_PUBLIC_URL', 'r2'), {
    region: 'auto',
    endpoint: `https://${required('R2_ACCOUNT_ID', 'r2')}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: required('R2_ACCESS_KEY_ID', 'r2'), secretAccessKey: required('R2_SECRET_ACCESS_KEY', 'r2') },
  });
}

export function s3Storage(): Storage {
  return bucketStorage(required('S3_BUCKET', 's3'), required('S3_PUBLIC_URL', 's3'), {
    region: required('S3_REGION', 's3'),
    endpoint: required('S3_ENDPOINT', 's3'),
    // The bucket goes in the path, not in the host name. Supabase needs this.
    forcePathStyle: true,
    credentials: { accessKeyId: required('S3_ACCESS_KEY_ID', 's3'), secretAccessKey: required('S3_SECRET_ACCESS_KEY', 's3') },
  });
}

// What R2 and the other S3 services share
function bucketStorage(bucket: string, publicUrl: string, options: S3ClientConfig): Storage {
  const publicBase = publicUrl.replace(/\/+$/, '');
  const client = new S3Client(options);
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
    else if (driver === 's3') current = s3Storage();
    else if (driver === 'local') current = localStorage(LOCAL_UPLOAD_DIR);
    else throw new Error(`Unknown STORAGE_DRIVER "${driver}". Use local, r2, or s3`);
  }
  return current;
}

// Tests swap in their own storage
export function setStorage(s: Storage | null) {
  current = s;
}
