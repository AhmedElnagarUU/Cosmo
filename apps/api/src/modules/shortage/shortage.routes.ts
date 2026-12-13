import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { shortageConfirmSchema, shortageMatchSchema } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { requireCustomer, requireLogin, requireRoles } from '../../core/permissions';
import { auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { config } from '../../core/config';
import { AppError } from '../../core/errors';
import { customerFor } from '../orders/orders.service';
import { matchShortageList, rememberNames } from './shortage.service';

// Order from a shortage list, step 1 (docs/sub-plans/11-order-from-shortage-list.md).
// The sheet is read on the device; only the rows' text arrives here, and it is not stored (C-96).

export const SHORTAGE_PATHS = ['/api/v1/shortage-lists/match', '/api/v1/shortage-lists/confirm'];
export const SHORTAGE_BODY_LIMIT = '512kb';

export function shortageRoutes(): Router {
  const r = Router();

  // The customer, or a sales employee for a customer they choose (C-32, C-93)
  function requirePlacer(...args: Parameters<typeof requireLogin>) {
    const [req] = args;
    if (req.auth?.userType === 'customer') return requireCustomer(...args);
    return requireRoles('sales')(...args);
  }

  const limit = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: config.isTest ? 1000 : 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.auth?.userId ?? 'anonymous',
    handler: () => {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', {
        en: 'Too many lists. Please try again in a few minutes',
        ar: 'قوائم كثيرة. حاول مرة أخرى بعد دقائق',
      });
    },
  });

  // Each row as found, choose one, not found, or out of stock. Adds nothing to any cart.
  r.post('/shortage-lists/match', requirePlacer, limit, async (req, res) => {
    const ctx = auth(req);
    const input = validate(shortageMatchSchema, req.body);
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const customer = await customerFor(trx, ctx, input.customerId);
      return matchShortageList(trx, customer.id, input.rows);
    });
    res.json(result);
  });

  // Remembers the names the person confirmed, for this customer (C-97)
  r.post('/shortage-lists/confirm', requirePlacer, limit, async (req, res) => {
    const ctx = auth(req);
    const input = validate(shortageConfirmSchema, req.body);
    const remembered = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const customer = await customerFor(trx, ctx, input.customerId);
      return rememberNames(trx, ctx.wholesalerId, customer.id, ctx.userId, input.choices);
    });
    res.json({ remembered });
  });

  return r;
}
