import { randomUUID } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import type { Trx } from '../../core/db';
import { AppError, errors } from '../../core/errors';
import { logActivity, type Actor } from '../../core/activity';
import { storage } from '../../core/storage';

// Product photos (docs/sub-plans/14-product-images.md, C-104, A-34 to A-38)
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const FORMATS = new Set(['jpeg', 'png', 'webp']);
const SIZES = { full: 1200, thumb: 320 };

const TEXTS = {
  image_type: { en: 'Choose a JPEG, PNG, or WebP image', ar: 'اختر صورة JPEG أو PNG أو WebP' },
  image_too_big: { en: 'The image must be 10 MB or less', ar: 'يجب ألا يزيد حجم الصورة عن ١٠ ميجابايت' },
  image_missing: { en: 'Choose an image', ar: 'اختر صورة' },
  not_an_image: { en: 'This file is not a picture that can be opened', ar: 'هذا الملف ليس صورة يمكن فتحها' },
};
export function imageError(code: keyof typeof TEXTS) {
  return new AppError(400, 'VALIDATION_FAILED', TEXTS[code], { fields: { image: code } });
}

// "abc/products/def/xyz.webp" -> "abc/products/def/xyz-thumb.webp"
export function thumbKey(key: string) {
  return key.replace(/\.webp$/, '-thumb.webp');
}

// The two addresses the API returns for a product, or nulls when it has no photo
export function imageUrls(key: string | null) {
  if (!key) return { imageUrl: null, thumbUrl: null };
  const s = storage();
  return { imageUrl: s.publicUrl(key), thumbUrl: s.publicUrl(thumbKey(key)) };
}

// Opens the file as an image and re-saves it (A-36). The original is never kept, so anything
// hidden in it (scripts, location, camera details) is gone. A file that is not a real image is refused.
export async function reencode(input: Buffer): Promise<{ full: Buffer; thumb: Buffer }> {
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw imageError('not_an_image');
  }
  if (!meta.format || !FORMATS.has(meta.format)) throw imageError('image_type');
  const resize = (size: number) =>
    sharp(input, { limitInputPixels: 40_000_000 })
      .rotate() // follow the phone's orientation before the metadata is dropped
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: size === SIZES.thumb ? 75 : 82 })
      .toBuffer();
  try {
    const [full, thumb] = await Promise.all([resize(SIZES.full), resize(SIZES.thumb)]);
    return { full, thumb };
  } catch {
    throw imageError('not_an_image');
  }
}

// Re-saves the file and stores both sizes. folder is, for example, "suggestions/<id>".
export async function storeImage(folder: string, file: Buffer): Promise<string> {
  const { full, thumb } = await reencode(file);
  const key = `${folder}/${randomUUID()}.webp`;
  await storage().put(key, full, 'image/webp');
  await storage().put(thumbKey(key), thumb, 'image/webp');
  return key;
}

// C-106: a product started from a suggestion gets its own copy of the photo, so later changes on either side
// never touch the other. If the photo cannot be copied, the product is still saved, without one.
export async function copyImage(from: string, wholesalerId: string, productId: string): Promise<string | null> {
  const key = `${wholesalerId}/products/${productId}/${randomUUID()}.webp`;
  try {
    await storage().copy(from, key);
    await storage().copy(thumbKey(from), thumbKey(key));
    return key;
  } catch (e) {
    console.error('Could not copy the suggested image', from, e);
    return null;
  }
}

// Saves the new photo, points the product at it, then removes the old one (A-38).
// The files are saved before the transaction ends: if the database step fails, the new files are removed.
export async function setProductImage(trx: Trx, actor: Actor, wholesalerId: string, productId: string, file: Buffer) {
  const product = await trx.selectFrom('products').select(['id', 'image_key', 'name_en']).where('id', '=', productId).forUpdate().executeTakeFirst();
  if (!product) throw errors.notFound();
  const key = await storeImage(`${wholesalerId}/products/${productId}`, file);
  try {
    await trx.updateTable('products').set({ image_key: key, updated_at: new Date() }).where('id', '=', productId).execute();
    await logActivity(trx, actor, { action: product.image_key ? 'product_image_changed' : 'product_image_added', entityType: 'product', entityId: productId, details: { nameEn: product.name_en } });
  } catch (e) {
    await storage().remove([key, thumbKey(key)]).catch(() => {});
    throw e;
  }
  return product.image_key;
}

export async function removeProductImage(trx: Trx, actor: Actor, productId: string) {
  const product = await trx.selectFrom('products').select(['id', 'image_key', 'name_en']).where('id', '=', productId).forUpdate().executeTakeFirst();
  if (!product) throw errors.notFound();
  if (!product.image_key) return null;
  await trx.updateTable('products').set({ image_key: null, updated_at: new Date() }).where('id', '=', productId).execute();
  await logActivity(trx, actor, { action: 'product_image_removed', entityType: 'product', entityId: productId, details: { nameEn: product.name_en } });
  return product.image_key;
}

// Called after the transaction is saved. A failed delete only leaves old files behind (A-38).
export async function deleteOldImage(key: string | null) {
  if (!key) return;
  await storage().remove([key, thumbKey(key)]).catch((e) => console.error('Could not delete old product image', key, e));
}
