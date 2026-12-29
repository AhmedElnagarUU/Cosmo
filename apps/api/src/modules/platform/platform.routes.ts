import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import {
  WHOLESALER_FILTERS, changePasswordSchema, createWholesalerSchema, platformLoginSchema, resetOwnerPasswordSchema,
  createSuggestionSchema, updateSuggestionSchema, updateWholesalerSchema, type WholesalerFilter,
} from '@cosmo/shared';
import { PLATFORM_COOKIE, PLATFORM_SESSION_MAX_MS, config } from '../../core/config';
import { errors } from '../../core/errors';
import { clientIp, notFoundHandler, pageOf, param } from '../../core/http';
import { validate } from '../../core/validation';
import { imageError } from '../catalog/images.service';
import { oneImage } from '../catalog/images.routes';
import * as suggestions from './suggestions.service';
import * as auth from './platform.auth';
import { platformAdmin } from './platform.auth';
import * as service from './platform.service';

const queryText = (req: Request) => (typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '');
// A filter that is not an id finds nothing, instead of showing everything
const queryId = (req: Request, name: string) => {
  const v = req.query[name];
  if (v === undefined || v === '') return undefined;
  if (typeof v !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) throw errors.notFound();
  return v;
};

// The platform admin panel: /api/v1/platform. Mounted only when PLATFORM_KEY is set.
export function platformRoutes(key: Buffer): Router {
  const r = Router();

  // Limit per internet address, the same as the normal login
  const passwordLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.isTest ? 1000 : 30,
    keyGenerator: (req) => clientIp(req),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw errors.tooManyAttempts();
    },
  });

  // Some answers hold a temporary password, so no answer is ever kept by a browser or a proxy
  r.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  r.post('/login', passwordLimit, async (req, res) => {
    const token = await auth.login(res.locals.db, key, validate(platformLoginSchema, req.body));
    res.cookie(PLATFORM_COOKIE, token, { ...auth.platformCookieOptions(), maxAge: PLATFORM_SESSION_MAX_MS });
    res.json({ ok: true });
  });

  r.use(auth.requirePlatformAdmin);

  r.post('/logout', async (req, res) => {
    await auth.logout(res.locals.db, platformAdmin(req).sessionId);
    res.clearCookie(PLATFORM_COOKIE, auth.platformCookieOptions());
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    const { name, email, mustChangePassword } = platformAdmin(req);
    res.json({ name, email, mustChangePassword });
  });

  r.post('/change-password', passwordLimit, async (req, res) => {
    const input = validate(changePasswordSchema, req.body);
    await auth.changePassword(res.locals.db, platformAdmin(req), input.currentPassword, input.newPassword);
    res.json({ ok: true });
  });

  r.get('/wholesalers', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    const status = WHOLESALER_FILTERS.find((s) => s === req.query.status) ?? ('all' satisfies WholesalerFilter);
    const { items, total } = await service.listWholesalers(res.locals.db, { q, status, limit, offset });
    res.json({ items, page, limit, total });
  });

  r.post('/wholesalers', async (req, res) => {
    const input = validate(createWholesalerSchema, req.body);
    res.status(201).json(await service.createWholesaler(res.locals.db, input, platformAdmin(req).adminId));
  });

  r.get('/wholesalers/:id', async (req, res) => {
    res.json(await service.getWholesaler(res.locals.db, param(req, 'id')));
  });

  r.patch('/wholesalers/:id', async (req, res) => {
    const input = validate(updateWholesalerSchema, req.body);
    res.json(await service.updateWholesaler(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), input));
  });

  r.post('/wholesalers/:id/deactivate', async (req, res) => {
    res.json(await service.setWholesalerActive(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), false));
  });

  r.post('/wholesalers/:id/activate', async (req, res) => {
    res.json(await service.setWholesalerActive(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), true));
  });

  r.post('/wholesalers/:id/reset-owner-password', async (req, res) => {
    const { ownerId } = validate(resetOwnerPasswordSchema, req.body);
    res.json(await service.resetOwnerPasswordById(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), ownerId));
  });

  r.get('/summary', async (_req, res) => {
    res.json(await service.platformSummary(res.locals.db));
  });

  r.get('/customers', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const { items, total } = await service.listAllCustomers(res.locals.db, { q: queryText(req), wholesalerId: queryId(req, 'wholesalerId'), limit, offset });
    res.json({ items, page, limit, total });
  });

  r.get('/products', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const { items, total } = await service.listAllProducts(res.locals.db, {
      q: queryText(req), wholesalerId: queryId(req, 'wholesalerId'), suggestionId: queryId(req, 'suggestionId'), limit, offset,
    });
    res.json({ items, page, limit, total });
  });

  // Product suggestions (C-106)
  r.get('/suggestions', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const { items, total } = await suggestions.listSuggestions(res.locals.db, { q: queryText(req), withoutImage: req.query.image === 'missing', limit, offset });
    res.json({ items, page, limit, total });
  });

  r.post('/suggestions', async (req, res) => {
    res.status(201).json(await suggestions.createSuggestion(res.locals.db, platformAdmin(req).adminId, validate(createSuggestionSchema, req.body)));
  });

  r.patch('/suggestions/:id', async (req, res) => {
    res.json(await suggestions.updateSuggestion(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), validate(updateSuggestionSchema, req.body)));
  });

  r.put('/suggestions/:id/image', oneImage, async (req, res) => {
    if (!req.file) throw imageError('image_missing');
    res.json(await suggestions.setSuggestionImage(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), req.file.buffer));
  });

  r.delete('/suggestions/:id/image', async (req, res) => {
    res.json(await suggestions.setSuggestionImage(res.locals.db, platformAdmin(req).adminId, param(req, 'id'), null));
  });

  r.get('/activity', async (req, res) => {
    const { page, limit, offset } = pageOf(req);
    const { items, total } = await service.listPlatformActivity(res.locals.db, limit, offset);
    res.json({ items, page, limit, total });
  });

  // Nothing falls through to the routes of wholesalers
  r.use(notFoundHandler);
  return r;
}
