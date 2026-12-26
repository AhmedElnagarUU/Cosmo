import express, { Router, type Response } from 'express';
import { normalizeSearch } from '@cosmo/shared';
import { requireLogin, requireRoles } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { logActivity } from '../../core/activity';
import { errors } from '../../core/errors';
import { param } from '../../core/http';
import { IMAGE_BODY_LIMIT, IMAGE_TYPES, imageUrls, removeUnusedImage, saveImage, toWebp } from './images.service';

export const imageBody = express.raw({ type: IMAGE_TYPES, limit: IMAGE_BODY_LIMIT });

export function sizeOf(value: unknown): 'large' | 'small' {
  if (value !== 'large' && value !== 'small') throw errors.notFound();
  return value;
}

export function sendImage(res: Response, file: Buffer | undefined) {
  if (!file) throw errors.notFound();
  // An image row never changes, so the browser can keep it
  res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=31536000, immutable' }).send(file);
}

export const likeTerm = (q: unknown) => {
  const term = typeof q === 'string' ? normalizeSearch(q.slice(0, 100)) : '';
  return term ? `%${term.replace(/[%_\\]/g, (m) => '\\' + m)}%` : null;
};

export function imageRoutes(): Router {
  const r = Router();

  r.get('/images/:id/:size', requireLogin, async (req, res) => {
    const id = param(req, 'id');
    const size = sizeOf(req.params.size);
    const row = await withTenant(res.locals.db, auth(req).wholesalerId, (trx) =>
      trx.selectFrom('images').select(`${size} as file`).where('id', '=', id).executeTakeFirst(),
    );
    sendImage(res, row?.file);
  });

  // The wholesaler's own picture for a product
  r.put('/products/:id/image', requireRoles('stock_manager'), imageBody, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const files = await toWebp(req.body);
    const imageId = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const before = await trx.selectFrom('products').select(['image_id', 'name_en']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!before) throw errors.notFound();
      const next = await saveImage(trx, ctx.wholesalerId, files);
      await trx.updateTable('products').set({ image_id: next, updated_at: new Date() }).where('id', '=', id).execute();
      await removeUnusedImage(trx, before.image_id);
      await logActivity(trx, actorOf(ctx), { action: 'product_changed', entityType: 'product', entityId: id, details: { nameEn: before.name_en, image: 'changed' } });
      return next;
    });
    res.json({ image: imageUrls(imageId) });
  });

  r.delete('/products/:id/image', requireRoles('stock_manager'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const before = await trx.selectFrom('products').select(['image_id', 'name_en']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!before) throw errors.notFound();
      if (!before.image_id) return;
      await trx.updateTable('products').set({ image_id: null, updated_at: new Date() }).where('id', '=', id).execute();
      await removeUnusedImage(trx, before.image_id);
      await logActivity(trx, actorOf(ctx), { action: 'product_changed', entityType: 'product', entityId: id, details: { nameEn: before.name_en, image: 'removed' } });
    });
    res.json({ image: null });
  });

  // Names and pictures offered by the platform, for the "add product" screen
  r.get('/product-suggestions', requireRoles('stock_manager'), async (req, res) => {
    const term = likeTerm(req.query.q);
    let q = res.locals.db.selectFrom('product_suggestions').select(['id', 'name_ar', 'name_en', 'image_id']).where('is_active', '=', true);
    if (term) q = q.where('search_text', 'like', term);
    const rows = await q.orderBy('name_en').limit(20).execute();
    res.json({ items: rows.map((s) => ({ id: s.id, nameAr: s.name_ar, nameEn: s.name_en, image: imageUrls(s.image_id) })) });
  });

  return r;
}
