import { Router, type NextFunction, type Request, type Response } from 'express';
import { readShortageListSchema, updateAiSettingsSchema } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { requireLogin, requireOwner } from '../../core/permissions';
import { auth } from '../../core/context';
import { errors } from '../../core/errors';
import { aiUsageSummary, checkAi, getAiSettings, updateAiSettings } from './ai.service';
import { readShortageList } from './shortage-reader';

// A photo is sent as base64 in JSON, so this path takes a larger body (see app.ts)
export const AI_READ_PATHS = ['/api/v1/shortage-lists/read'];
export const AI_READ_BODY_LIMIT = '8mb';

// The shortage list is for customers and sales employees (C-93, C-32). The owner can do what sales can.
function requireShortageListUser(req: Request, res: Response, next: NextFunction) {
  requireLogin(req, res, () => {
    const a = req.auth!;
    if (a.userType === 'customer' || a.roles.includes('owner') || a.roles.includes('sales')) return next();
    throw errors.notAllowed();
  });
}

export function aiRoutes(): Router {
  const r = Router();

  // OWN-16: the switch and the monthly limit
  r.get('/ai/settings', requireOwner, async (req, res) => {
    const ctx = auth(req);
    res.json(await getAiSettings(res.locals.db, ctx.wholesalerId));
  });

  r.patch('/ai/settings', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const input = validate(updateAiSettingsSchema, req.body);
    res.json(await updateAiSettings(res.locals.db, { wholesalerId: ctx.wholesalerId, userId: ctx.userId }, input));
  });

  // OWN-16: this month's use and cost per feature
  r.get('/ai/usage', requireOwner, async (req, res) => {
    const ctx = auth(req);
    res.json(await aiUsageSummary(res.locals.db, ctx.wholesalerId));
  });

  // Whether the photo and paste options can be offered. Says only yes or no, and why not.
  r.get('/ai/status', requireShortageListUser, async (req, res) => {
    const ctx = auth(req);
    const s = await checkAi({ db: res.locals.db, wholesalerId: ctx.wholesalerId, userId: ctx.userId }, 'shortage_read');
    res.json(s.allowed ? { available: true, reason: null } : { available: false, reason: s.reason });
  });

  // CUS-17, SAL-06: read the rows of a photo or pasted text. Returns rows only; matching is the
  // same request as for a sheet. Nothing is stored except the usage log line (C-96).
  r.post('/shortage-lists/read', requireShortageListUser, async (req, res) => {
    const ctx = auth(req);
    const input = validate(readShortageListSchema, req.body);
    res.json(await readShortageList({ db: res.locals.db, wholesalerId: ctx.wholesalerId, userId: ctx.userId }, input));
  });

  return r;
}
