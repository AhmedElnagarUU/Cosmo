import sharp from 'sharp';
import type { Trx } from '../../core/db';
import { errors } from '../../core/errors';

export const IMAGE_BODY_LIMIT = '10mb';
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const notAnImage = () => errors.rule({ en: 'Choose a JPEG, PNG, or WebP image', ar: 'اختر صورة بصيغة JPEG أو PNG أو WebP' }, { field: 'image' });

// Re-saves the picture as two WebP files. This makes it small, and drops everything hidden in it, such as the GPS place.
export async function toWebp(input: unknown): Promise<{ large: Buffer; small: Buffer }> {
  if (!Buffer.isBuffer(input) || input.length === 0) throw notAnImage();
  try {
    const open = () => sharp(input, { limitInputPixels: 40_000_000 });
    const { format } = await open().metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw notAnImage();
    const save = (size: number, quality: number) =>
      open().rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();
    return { large: await save(1000, 80), small: await save(300, 75) };
  } catch {
    throw notAnImage();
  }
}

export const imageUrls = (id: string | null, base = '/api/v1/images') =>
  id ? { large: `${base}/${id}/large`, small: `${base}/${id}/small` } : null;

export async function saveImage(trx: Trx, wholesalerId: string | null, files: { large: Buffer; small: Buffer }) {
  const row = await trx.insertInto('images').values({ wholesaler_id: wholesalerId, ...files }).returning('id').executeTakeFirstOrThrow();
  return row.id;
}

// Removes a picture that nothing uses any more. Row level security limits it to the caller's own pictures.
export async function removeUnusedImage(trx: Trx, id: string | null) {
  if (!id) return;
  await trx
    .deleteFrom('images')
    .where('id', '=', id)
    .where((eb) => eb.not(eb.exists(eb.selectFrom('products').select('products.id').where('products.image_id', '=', id))))
    .where((eb) => eb.not(eb.exists(eb.selectFrom('product_suggestions').select('product_suggestions.id').where('product_suggestions.image_id', '=', id))))
    .execute();
}
