import { Router, type Request } from 'express';
import { sql } from 'kysely';
import {
  createProductSchema,
  listItemSchema,
  offerSchema,
  priceChangeSchema,
  updateListItemSchema,
  updateProductSchema,
} from '@cosmo/shared';
import { validate } from '../../core/validation';
import { requireLogin, requireOwner, allow } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { logActivity } from '../../core/activity';
import { errors } from '../../core/errors';
import { pageOf, param } from '../../core/http';
import { changePrices, createProduct, getProduct, listProducts, updateProduct, type Viewer } from './products.service';
import { todayIn } from '../stock/stock.service';

const LISTS = {
  categories: 'categories',
  brands: 'brands',
  'dosage-forms': 'dosage_forms',
} as const;

function viewerOf(req: Request): Viewer {
  const a = auth(req);
  return { kind: a.userType, isOwner: a.isOwner, boxes: a.boxes };
}

export function catalogRoutes(): Router {
  const r = Router();

  // Lists: categories, brands, dosage forms (C-74)
  for (const [path, table] of Object.entries(LISTS)) {
    r.get(`/${path}`, requireLogin, async (req, res) => {
      const ctx = auth(req);
      const includeInactive = ctx.userType === 'employee' && req.query.status === 'all';
      const rows = await withTenant(res.locals.db, ctx.wholesalerId, (trx) => {
        let q = trx.selectFrom(table).selectAll();
        if (!includeInactive) q = q.where('is_active', '=', true);
        return q.orderBy(sql`lower(name_en)`).execute();
      });
      res.json({
        items: rows.map((x) => ({
          id: x.id,
          nameAr: x.name_ar,
          nameEn: x.name_en,
          isActive: x.is_active,
          ...('applies_to' in x ? { appliesTo: x.applies_to } : {}),
        })),
      });
    });

    r.post(`/${path}`, allow('products.manage'), async (req, res) => {
      const ctx = auth(req);
      const input = validate(listItemSchema, req.body);
      const row = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
        const created = await trx
          .insertInto(table)
          .values({
            wholesaler_id: ctx.wholesalerId,
            name_ar: input.nameAr,
            name_en: input.nameEn,
            ...(table === 'categories' && input.appliesTo ? { applies_to: input.appliesTo } : {}),
          })
          .returning(['id'])
          .executeTakeFirstOrThrow();
        await logActivity(trx, actorOf(ctx), { action: `${table}_added`, entityType: table, entityId: created.id, details: input });
        return created;
      });
      res.status(201).json({ id: row.id, ...input });
    });

    r.patch(`/${path}/:id`, allow('products.manage'), async (req, res) => {
      const ctx = auth(req);
      const id = param(req, 'id');
      const input = validate(updateListItemSchema, req.body);
      await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
        const updated = await trx
          .updateTable(table)
          .set({
            ...(input.nameAr !== undefined && { name_ar: input.nameAr }),
            ...(input.nameEn !== undefined && { name_en: input.nameEn }),
            ...(input.isActive !== undefined && { is_active: input.isActive }),
            ...(table === 'categories' && input.appliesTo ? { applies_to: input.appliesTo } : {}),
          })
          .where('id', '=', id)
          .returning('id')
          .executeTakeFirst();
        if (!updated) throw errors.notFound();
        await logActivity(trx, actorOf(ctx), { action: `${table}_changed`, entityType: table, entityId: id, details: input });
      });
      res.json({ ok: true });
    });
  }

  // Products (OWN-06). Customers see a limited view (C-56).
  r.get('/products', requireLogin, async (req, res) => {
    const ctx = auth(req);
    const { page, limit, offset } = pageOf(req);
    const str = (k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string).trim() : undefined);
    const uuid = (k: string) => {
      const v = str(k);
      return v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
    };
    const result = await withTenant(res.locals.db, ctx.wholesalerId, (trx) =>
      listProducts(trx, ctx.wholesalerId, viewerOf(req), {
        search: str('q')?.slice(0, 100),
        barcode: str('barcode')?.slice(0, 64),
        type: str('type'),
        categoryId: uuid('categoryId'),
        brandId: uuid('brandId'),
        status: str('status'),
        outOfStock: str('stock') === 'out',
        limit,
        offset,
      }),
    );
    res.json({ items: result.items, page, limit, total: result.total });
  });

  r.get('/products/:id', requireLogin, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => getProduct(trx, ctx.wholesalerId, viewerOf(req), id)));
  });

  r.post('/products', allow('products.manage'), async (req, res) => {
    const ctx = auth(req);
    const input = validate(createProductSchema, req.body);
    const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const id = await createProduct(trx, actorOf(ctx), input);
      return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
    });
    res.status(201).json(product);
  });

  // Prices are not changed here (C-64)
  r.patch('/products/:id', allow('products.manage'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(updateProductSchema, req.body);
    const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await updateProduct(trx, actorOf(ctx), id, input);
      return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
    });
    res.json(product);
  });

  r.patch('/products/:id/price', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(priceChangeSchema, req.body);
    const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await changePrices(trx, actorOf(ctx), id, input);
      return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
    });
    res.json(product);
  });

  r.get('/products/:id/price-history', allow('products.cost'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const rows = await withTenant(res.locals.db, ctx.wholesalerId, (trx) =>
      trx
        .selectFrom('price_history as h')
        .leftJoin('employees as e', 'e.user_id', 'h.changed_by')
        .select(['h.price_type', 'h.old_price', 'h.new_price', 'h.changed_at', 'e.name'])
        .where('h.product_id', '=', id)
        .orderBy('h.changed_at', 'desc')
        .limit(50)
        .execute(),
    );
    res.json({ items: rows.map((h) => ({ priceType: h.price_type, oldPrice: h.old_price, newPrice: h.new_price, changedAt: h.changed_at, changedBy: h.name })) });
  });

  for (const [action, active] of [['deactivate', false], ['activate', true]] as const) {
    r.post(`/products/:id/${action}`, allow('products.manage'), async (req, res) => {
      const ctx = auth(req);
      const id = param(req, 'id');
      const product = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
        const row = await trx.updateTable('products').set({ is_active: active, updated_at: new Date() }).where('id', '=', id).returning('name_en').executeTakeFirst();
        if (!row) throw errors.notFound();
        await logActivity(trx, actorOf(ctx), { action: `product_${action}d`, entityType: 'product', entityId: id, details: { nameEn: row.name_en } });
        return getProduct(trx, ctx.wholesalerId, viewerOf(req), id);
      });
      res.json(product);
    });
  }

  // Offers (C-41, OWN-13)
  r.get('/offers', requireLogin, async (req, res) => {
    const ctx = auth(req);
    const rows = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow();
      const today = todayIn(w.time_zone);
      let q = trx
        .selectFrom('offers as o')
        .innerJoin('products as p', 'p.id', 'o.product_id')
        .select(['o.id', 'o.product_id', 'o.offer_type', 'o.discount_percent', 'o.buy_quantity', 'o.free_quantity', 'o.starts_on', 'o.ends_on', 'p.name_ar', 'p.name_en'])
        .where('o.is_active', '=', true)
        .where('p.is_active', '=', true);
      // Customers see only offers that apply today
      if (ctx.userType === 'customer') {
        q = q
          .where((eb) => eb.or([eb('o.starts_on', 'is', null), eb('o.starts_on', '<=', today)]))
          .where((eb) => eb.or([eb('o.ends_on', 'is', null), eb('o.ends_on', '>=', today)]));
      }
      return q.orderBy('o.created_at', 'desc').limit(200).execute();
    });
    res.json({
      items: rows.map((o) => ({
        id: o.id,
        productId: o.product_id,
        product: { nameAr: o.name_ar, nameEn: o.name_en },
        offerType: o.offer_type,
        discountPercent: o.discount_percent,
        buyQuantity: o.buy_quantity,
        freeQuantity: o.free_quantity,
        startsOn: o.starts_on,
        endsOn: o.ends_on,
      })),
    });
  });

  r.post('/offers', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const input = validate(offerSchema, req.body);
    const created = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const product = await trx.selectFrom('products').select(['id', 'name_en']).where('id', '=', input.productId).executeTakeFirst();
      if (!product) throw errors.notFound();
      // One offer per product at a time (C-41). Ended offers are switched off first.
      const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow();
      const today = todayIn(w.time_zone);
      await trx
        .updateTable('offers')
        .set({ is_active: false, stopped_at: new Date() })
        .where('product_id', '=', product.id)
        .where('is_active', '=', true)
        .where('ends_on', '<', today)
        .execute();
      const existing = await trx.selectFrom('offers').select('id').where('product_id', '=', product.id).where('is_active', '=', true).executeTakeFirst();
      if (existing) {
        throw errors.rule({ en: 'This product already has an offer. Stop it first', ar: 'هذا المنتج عليه عرض بالفعل. أوقفه أولاً' });
      }
      const row = await trx
        .insertInto('offers')
        .values({
          wholesaler_id: ctx.wholesalerId,
          product_id: product.id,
          offer_type: input.offerType,
          discount_percent: input.offerType === 'discount' ? input.discountPercent : null,
          buy_quantity: input.offerType === 'bonus' ? input.buyQuantity : null,
          free_quantity: input.offerType === 'bonus' ? input.freeQuantity : null,
          starts_on: input.startsOn ?? null,
          ends_on: input.endsOn ?? null,
          created_by: ctx.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await logActivity(trx, actorOf(ctx), { action: 'offer_created', entityType: 'product', entityId: product.id, details: { ...input } });
      return row;
    });
    res.status(201).json({ id: created.id });
  });

  r.post('/offers/:id/stop', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const row = await trx
        .updateTable('offers')
        .set({ is_active: false, stopped_at: new Date() })
        .where('id', '=', id)
        .where('is_active', '=', true)
        .returning('product_id')
        .executeTakeFirst();
      if (!row) throw errors.notFound();
      await logActivity(trx, actorOf(ctx), { action: 'offer_stopped', entityType: 'product', entityId: row.product_id, details: { offerId: id } });
    });
    res.json({ ok: true });
  });

  return r;
}
