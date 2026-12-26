import express, { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { requireRoles } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { param } from '../../core/http';
import { storage } from '../../core/storage';
import { searchSuggestions } from './suggestions.service';
import { getProduct, type Viewer } from './products.service';
import { IMAGE_MAX_BYTES, IMAGE_TYPES, deleteOldImage, imageError, removeProductImage, setProductImage } from './images.service';

// Product photos (docs/sub-plans/14-product-images.md). The owner and the stock manager only (A-35).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, done) => (IMAGE_TYPES.includes(file.mimetype) ? done(null, true) : done(imageError('image_type'))),
});

export function oneImage(req: Request, res: Response, next: NextFunction) {
  upload.single('image')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) return next(imageError(err.code === 'LIMIT_FILE_SIZE' ? 'image_too_big' : 'image_missing'));
    next(err);
  });
}

function viewerOf(req: Request): Viewer {
  const a = auth(req);
  return { kind: a.userType, roles: a.roles };
}

export function productImageRoutes() {
  const r = Router();

  r.put('/products/:id/image', requireRoles('stock_manager'), oneImage, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    if (!req.file) throw imageError('image_missing');
    const file = req.file.buffer;
    let old: string | null = null;
    const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      old = await setProductImage(trx, actorOf(ctx), ctx.wholesalerId, id, file);
      return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
    });
    await deleteOldImage(old);
    res.json(product);
  });

  r.delete('/products/:id/image', requireRoles('stock_manager'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    let old: string | null = null;
    const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      old = await removeProductImage(trx, actorOf(ctx), id);
      return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
    });
    await deleteOldImage(old);
    res.json(product);
  });

  // Names and photos the platform offers, for the "add product" screen (C-106)
  r.get('/product-suggestions', requireRoles('stock_manager'), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    res.json({ items: await searchSuggestions(res.locals.db, q) });
  });

  return r;
}

// Development only: serves photos saved by the local driver. In staging and production photos come from R2.
export function localMediaRoutes() {
  const servers = new Map<string, ReturnType<typeof express.static>>();
  return (req: Request, res: Response, next: NextFunction) => {
    const dir = storage().localDir;
    if (!dir) return next();
    if (!servers.has(dir)) servers.set(dir, express.static(dir, { immutable: true, maxAge: '365d', index: false, dotfiles: 'deny' }));
    servers.get(dir)!(req, res, next);
  };
}
