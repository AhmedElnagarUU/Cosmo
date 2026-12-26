import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { sql } from 'kysely';
import {
  createWholesalerSchema,
  normalizeSearch,
  platformLoginSchema,
  suggestionSchema,
  updateSuggestionSchema,
  updateWholesalerSchema,
} from '@cosmo/shared';
import { PLATFORM_SESSION_COOKIE, config } from '../../core/config';
import type { Db } from '../../core/db';
import { errors } from '../../core/errors';
import { pageOf, param } from '../../core/http';
import { validate } from '../../core/validation';
import { imageBody, likeTerm, sendImage, sizeOf } from '../images/images.routes';
import { imageUrls, removeUnusedImage, saveImage, toWebp } from '../images/images.service';
import { adminOf, logPlatform, platformCookieOptions, platformLogin, requirePlatformAdmin } from './admin-auth';
import { createWholesaler, resetOwnerPassword } from './platform.service';

const images = (id: string | null) => imageUrls(id, '/api/v1/platform/images');
const uuidOf = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);

// Our own admin panel (docs/technical/02-api-design.md, area 13).
// db connects as cosmo_platform, which can read chosen columns of every wholesaler.
export function platformRoutes(db: Db): Router {
  const r = Router();

  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.isTest ? 1000 : 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw errors.tooManyAttempts();
    },
  });
  r.post('/login', loginLimit, async (req, res) => {
    const token = await platformLogin(db, validate(platformLoginSchema, req.body));
    res.cookie(PLATFORM_SESSION_COOKIE, token, platformCookieOptions());
    res.json({ ok: true });
  });

  // Everything below needs a logged-in administrator
  r.use(requirePlatformAdmin(db));

  r.post('/logout', async (_req, res) => {
    await db.deleteFrom('platform_sessions').where('id', '=', adminOf(res).sessionId).execute();
    res.clearCookie(PLATFORM_SESSION_COOKIE, platformCookieOptions());
    res.json({ ok: true });
  });

  r.get('/me', (_req, res) => {
    const { name, email } = adminOf(res);
    res.json({ name, email });
  });

  const count = (expr = sql`*`) => sql<number>`count(${expr})::int`;

  r.get('/dashboard', async (_req, res) => {
    const [w, c, p, s] = await Promise.all([
      db.selectFrom('wholesalers').select([count().as('total'), sql<number>`(count(*) filter (where is_active))::int`.as('active')]).executeTakeFirstOrThrow(),
      // The same pharmacy can have an account at several wholesalers. The phone number shows how many there really are.
      db.selectFrom('customers').select([count().as('total'), sql<number>`(count(*) filter (where is_active))::int`.as('active'), count(sql`distinct phone`).as('unique')]).executeTakeFirstOrThrow(),
      db.selectFrom('products').select([count().as('total'), sql<number>`(count(*) filter (where is_active))::int`.as('active')]).executeTakeFirstOrThrow(),
      db.selectFrom('product_suggestions').select([count().as('total'), sql<number>`(count(*) filter (where image_id is null))::int`.as('withoutImage')]).executeTakeFirstOrThrow(),
    ]);
    res.json({ wholesalers: { ...w, stopped: w.total - w.active }, pharmacies: c, products: p, suggestions: s });
  });

  // Wholesalers
  const wholesalerRows = () =>
    db.selectFrom('wholesalers as w').select((eb) => [
      'w.id', 'w.name', 'w.login_code', 'w.phone', 'w.address', 'w.is_active', 'w.created_at',
      eb.selectFrom('customers').whereRef('customers.wholesaler_id', '=', 'w.id').select(count().as('n')).as('pharmacies'),
      eb.selectFrom('products').whereRef('products.wholesaler_id', '=', 'w.id').select(count().as('n')).as('products'),
      eb.selectFrom('users').whereRef('users.wholesaler_id', '=', 'w.id').select(sql<Date | null>`max(users.last_login_at)`.as('at')).as('last_login'),
    ]);
  type Row = Awaited<ReturnType<ReturnType<typeof wholesalerRows>['execute']>>[number];
  const wholesalerOut = (w: Row) => ({
    id: w.id, name: w.name, loginCode: w.login_code, phone: w.phone, address: w.address, isActive: w.is_active,
    createdAt: w.created_at, pharmacies: w.pharmacies ?? 0, products: w.products ?? 0, lastLoginAt: w.last_login,
  });

  r.get('/wholesalers', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const status = req.query.status === 'active' ? true : req.query.status === 'stopped' ? false : undefined;
    const term = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
    let rows = wholesalerRows();
    let total = db.selectFrom('wholesalers as w').select(count().as('n'));
    if (q) {
      rows = rows.where((eb) => eb.or([eb('w.name', 'ilike', term), eb('w.login_code', 'ilike', term)]));
      total = total.where((eb) => eb.or([eb('w.name', 'ilike', term), eb('w.login_code', 'ilike', term)]));
    }
    if (status !== undefined) {
      rows = rows.where('w.is_active', '=', status);
      total = total.where('w.is_active', '=', status);
    }
    const [items, t] = await Promise.all([rows.orderBy('w.created_at', 'desc').orderBy('w.id').limit(limit).offset(offset).execute(), total.executeTakeFirstOrThrow()]);
    res.json({ items: items.map(wholesalerOut), page, limit, total: t.n });
  });

  r.post('/wholesalers', async (req, res) => {
    const input = validate(createWholesalerSchema, req.body);
    if (await db.selectFrom('wholesalers').select('id').where('login_code', '=', input.loginCode).executeTakeFirst()) {
      throw errors.rule({ en: 'This login code is already used', ar: 'كود الدخول مستخدم بالفعل' }, { field: 'loginCode' });
    }
    const w = await createWholesaler(db, input);
    await logPlatform(db, adminOf(res).id, { action: 'wholesaler_created', entityType: 'wholesaler', entityId: w.wholesalerId, details: { name: input.name } });
    res.status(201).json({ id: w.wholesalerId, firstLogin: { loginCode: w.loginCode, phone: w.ownerPhone, temporaryPassword: w.temporaryPassword } });
  });

  r.get('/wholesalers/:id', async (req, res) => {
    const id = param(req, 'id');
    const w = await wholesalerRows().where('w.id', '=', id).executeTakeFirst();
    if (!w) throw errors.notFound();
    const owners = await db
      .selectFrom('employees as e')
      .innerJoin('employee_roles as r', 'r.employee_id', 'e.id')
      .innerJoin('users as u', 'u.id', 'e.user_id')
      .select(['u.id as userId', 'e.name', 'u.phone', 'u.is_active as isActive'])
      .where('e.wholesaler_id', '=', id)
      .where('r.role', '=', 'owner')
      .orderBy('e.name')
      .execute();
    res.json({ ...wholesalerOut(w), owners });
  });

  r.patch('/wholesalers/:id', async (req, res) => {
    const id = param(req, 'id');
    const input = validate(updateWholesalerSchema, req.body);
    const done = await db.updateTable('wholesalers').set(input).where('id', '=', id).returning('id').executeTakeFirst();
    if (!done) throw errors.notFound();
    await logPlatform(db, adminOf(res).id, { action: 'wholesaler_changed', entityType: 'wholesaler', entityId: id, details: input });
    res.json({ ok: true });
  });

  // A stopped wholesaler cannot be used by its employees or its pharmacies. Nothing is deleted.
  for (const [action, active] of [['stop', false], ['start', true]] as const) {
    r.post(`/wholesalers/:id/${action}`, async (req, res) => {
      const id = param(req, 'id');
      const w = await db.updateTable('wholesalers').set({ is_active: active }).where('id', '=', id).returning('name').executeTakeFirst();
      if (!w) throw errors.notFound();
      await logPlatform(db, adminOf(res).id, { action: active ? 'wholesaler_started' : 'wholesaler_stopped', entityType: 'wholesaler', entityId: id, details: { name: w.name } });
      res.json({ ok: true });
    });
  }

  // C-87: only after calling the owner to check who they are
  r.post('/wholesalers/:id/owners/:userId/reset-password', async (req, res) => {
    const id = param(req, 'id');
    const w = await db.selectFrom('wholesalers').select(['login_code', 'name']).where('id', '=', id).executeTakeFirst();
    const u = await db
      .selectFrom('users as u')
      .innerJoin('employees as e', 'e.user_id', 'u.id')
      .innerJoin('employee_roles as r', 'r.employee_id', 'e.id')
      .select('u.phone')
      .where('u.id', '=', param(req, 'userId'))
      .where('u.wholesaler_id', '=', id)
      .where('r.role', '=', 'owner')
      .executeTakeFirst();
    if (!w || !u) throw errors.notFound();
    const { temporaryPassword } = await resetOwnerPassword(db, w.login_code, u.phone);
    await logPlatform(db, adminOf(res).id, { action: 'owner_password_reset', entityType: 'wholesaler', entityId: id, details: { name: w.name } });
    res.json({ loginCode: w.login_code, phone: u.phone, temporaryPassword });
  });

  // Pharmacies of every wholesaler
  r.get('/pharmacies', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const wholesalerId = uuidOf(req.query.wholesalerId);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    let base = db.selectFrom('customers as c').innerJoin('wholesalers as w', 'w.id', 'c.wholesaler_id');
    if (wholesalerId) base = base.where('c.wholesaler_id', '=', wholesalerId);
    if (q) {
      const term = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      base = base.where((eb) => eb.or([eb('c.business_name', 'ilike', term), eb('c.contact_person', 'ilike', term), eb('c.phone', 'like', term)]));
    }
    const [items, t] = await Promise.all([
      base
        .select([
          'c.id', 'c.business_name as businessName', 'c.contact_person as contactPerson', 'c.phone', 'c.address', 'c.area',
          'c.is_active as isActive', 'c.created_at as createdAt', 'w.id as wholesalerId', 'w.name as wholesalerName',
        ])
        .orderBy('c.created_at', 'desc').orderBy('c.id').limit(limit).offset(offset).execute(),
      base.select(count().as('n')).executeTakeFirstOrThrow(),
    ]);
    res.json({ items, page, limit, total: t.n });
  });

  // Products of every wholesaler, to look at only. Each wholesaler manages its own.
  r.get('/products', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const wholesalerId = uuidOf(req.query.wholesalerId);
    const suggestionId = uuidOf(req.query.suggestionId);
    const term = likeTerm(req.query.q);
    let base = db.selectFrom('products as p').innerJoin('wholesalers as w', 'w.id', 'p.wholesaler_id');
    if (wholesalerId) base = base.where('p.wholesaler_id', '=', wholesalerId);
    if (suggestionId) base = base.where('p.suggestion_id', '=', suggestionId);
    if (term) base = base.where('p.search_text', 'like', term);
    const [items, t] = await Promise.all([
      base
        .select([
          'p.id', 'p.product_type as productType', 'p.name_ar as nameAr', 'p.name_en as nameEn', 'p.barcode', 'p.unit', 'p.pack_size as packSize',
          'p.selling_price as sellingPrice', 'p.is_active as isActive', 'p.image_id', 'w.id as wholesalerId', 'w.name as wholesalerName',
        ])
        .orderBy(sql`lower(p.name_en)`).orderBy('p.id').limit(limit).offset(offset).execute(),
      base.select(count().as('n')).executeTakeFirstOrThrow(),
    ]);
    res.json({ items: items.map(({ image_id, ...p }) => ({ ...p, image: images(image_id) })), page, limit, total: t.n });
  });

  // Suggestions: names and pictures a wholesaler can start a product from
  const names = (nameAr: string, nameEn: string) => ({
    name_ar: nameAr,
    name_en: nameEn,
    search_text: normalizeSearch(`${nameAr} ${nameEn}`),
    name_key: normalizeSearch(nameEn),
  });
  const nameIsFree = async (nameEn: string, exceptId?: string) => {
    let q = db.selectFrom('product_suggestions').select('id').where('name_key', '=', normalizeSearch(nameEn));
    if (exceptId) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw errors.rule({ en: 'You already have a suggestion with this name', ar: 'لديك اقتراح بهذا الاسم بالفعل' }, { field: 'nameEn' });
  };

  r.get('/suggestions', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const term = likeTerm(req.query.q);
    let base = db.selectFrom('product_suggestions as s');
    if (term) base = base.where('s.search_text', 'like', term);
    if (req.query.image === 'missing') base = base.where('s.image_id', 'is', null);
    const [items, t] = await Promise.all([
      base
        .select((eb) => [
          's.id', 's.name_ar as nameAr', 's.name_en as nameEn', 's.image_id', 's.is_active as isActive',
          eb.selectFrom('products').whereRef('products.suggestion_id', '=', 's.id').select(count(sql`distinct products.wholesaler_id`).as('n')).as('usedBy'),
        ])
        .orderBy('s.name_en').orderBy('s.id').limit(limit).offset(offset).execute(),
      base.select(count().as('n')).executeTakeFirstOrThrow(),
    ]);
    res.json({ items: items.map(({ image_id, ...s }) => ({ ...s, usedBy: s.usedBy ?? 0, image: images(image_id) })), page, limit, total: t.n });
  });

  r.post('/suggestions', async (req, res) => {
    const input = validate(suggestionSchema, req.body);
    await nameIsFree(input.nameEn);
    const s = await db.insertInto('product_suggestions').values(names(input.nameAr, input.nameEn)).returning('id').executeTakeFirstOrThrow();
    await logPlatform(db, adminOf(res).id, { action: 'suggestion_created', entityType: 'suggestion', entityId: s.id, details: { name: input.nameEn } });
    res.status(201).json({ id: s.id });
  });

  r.patch('/suggestions/:id', async (req, res) => {
    const id = param(req, 'id');
    const input = validate(updateSuggestionSchema, req.body);
    const before = await db.selectFrom('product_suggestions').select(['name_ar', 'name_en']).where('id', '=', id).executeTakeFirst();
    if (!before) throw errors.notFound();
    const nameEn = input.nameEn ?? before.name_en;
    await nameIsFree(nameEn, id);
    await db
      .updateTable('product_suggestions')
      .set({ ...names(input.nameAr ?? before.name_ar, nameEn), ...(input.isActive !== undefined && { is_active: input.isActive }), updated_at: new Date() })
      .where('id', '=', id)
      .execute();
    await logPlatform(db, adminOf(res).id, { action: 'suggestion_changed', entityType: 'suggestion', entityId: id, details: { name: nameEn, ...input } });
    res.json({ ok: true });
  });

  // Products made from the suggestion earlier keep the picture they were given
  const setImage = async (id: string, adminId: string, files: { large: Buffer; small: Buffer } | null) =>
    db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('product_suggestions').select(['image_id', 'name_en']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!before) throw errors.notFound();
      const next = files ? await saveImage(trx, null, files) : null;
      await trx.updateTable('product_suggestions').set({ image_id: next, updated_at: new Date() }).where('id', '=', id).execute();
      await removeUnusedImage(trx, before.image_id);
      await logPlatform(trx, adminId, { action: files ? 'suggestion_image_changed' : 'suggestion_image_removed', entityType: 'suggestion', entityId: id, details: { name: before.name_en } });
      return next;
    });
  r.put('/suggestions/:id/image', imageBody, async (req, res) => {
    const id = param(req, 'id');
    res.json({ image: images(await setImage(id, adminOf(res).id, await toWebp(req.body))) });
  });
  r.delete('/suggestions/:id/image', async (req, res) => {
    await setImage(param(req, 'id'), adminOf(res).id, null);
    res.json({ image: null });
  });

  r.get('/images/:id/:size', async (req, res) => {
    const size = sizeOf(req.params.size);
    const row = await db.selectFrom('images').select(`${size} as file`).where('id', '=', param(req, 'id')).executeTakeFirst();
    sendImage(res, row?.file);
  });

  r.get('/activity', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const [items, t] = await Promise.all([
      db
        .selectFrom('platform_activity as a')
        .leftJoin('platform_admins as p', 'p.id', 'a.admin_id')
        .select(['a.id', 'a.action', 'a.entity_type as entityType', 'a.entity_id as entityId', 'a.details', 'a.created_at as createdAt', 'p.name as adminName'])
        .orderBy('a.created_at', 'desc').orderBy('a.id').limit(limit).offset(offset).execute(),
      db.selectFrom('platform_activity').select(count().as('n')).executeTakeFirstOrThrow(),
    ]);
    res.json({ items, page, limit, total: t.n });
  });

  return r;
}
