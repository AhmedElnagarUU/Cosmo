import { Router } from 'express';
import type { AiStatus } from '@cosmo/shared';
import { aiState } from '../../core/ai';
import { auth } from '../../core/context';
import { requireLogin, requireRoles } from '../../core/permissions';

// Whether AI can help now (C-95)
export function aiRoutes(): Router {
  const r = Router();
  const staff = requireRoles('sales', 'stock_manager');

  // For the people whose screens can use AI. Only yes or no and why, never the cost.
  r.get('/ai/status', (...args) => (args[0].auth?.userType === 'customer' ? requireLogin : staff)(...args), async (req, res) => {
    const { reason } = await aiState(res.locals.db, res.locals.ai, auth(req).wholesalerId);
    const out: AiStatus = { available: reason === null, reason };
    res.json(out);
  });

  return r;
}
