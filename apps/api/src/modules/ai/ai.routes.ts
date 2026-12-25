import { Router } from 'express';
import { sql } from 'kysely';
import type { AiStatus, AiUsageReport } from '@cosmo/shared';
import { aiState, monthStart } from '../../core/ai';
import { auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { requireLogin, requireOwner, requireRoles } from '../../core/permissions';

// Whether AI can help now, and what it cost this month (C-95, OWN-16)
export function aiRoutes(): Router {
  const r = Router();
  const staff = requireRoles('sales', 'stock_manager');

  // For the people whose screens can use AI. Only yes or no and why, never the cost.
  r.get('/ai/status', (...args) => (args[0].auth?.userType === 'customer' ? requireLogin : staff)(...args), async (req, res) => {
    const { reason } = await aiState(res.locals.db, res.locals.ai, auth(req).wholesalerId);
    const out: AiStatus = { available: reason === null, reason };
    res.json(out);
  });

  r.get('/ai/usage', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const state = await aiState(res.locals.db, res.locals.ai, ctx.wholesalerId);
    const { rows, month } = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => ({
      // A request stopped by the limit was never sent, so it is not counted
      rows: await trx
        .selectFrom('ai_requests')
        .select((eb) => ['feature', eb.fn.countAll<string>().as('n'), eb.fn.sum<string>('cost_usd').as('cost')])
        .where('created_at', '>=', monthStart)
        .where('result', '!=', 'over_limit')
        .groupBy('feature')
        .execute(),
      month: await trx
        .selectFrom('wholesalers')
        .select(sql<string>`to_char(now() at time zone time_zone, 'YYYY-MM-01')`.as('start'))
        .where('id', '=', ctx.wholesalerId)
        .executeTakeFirstOrThrow(),
    }));
    const out: AiUsageReport = {
      enabled: state.enabled,
      configured: res.locals.ai !== null,
      monthStart: month.start,
      limitUsd: state.limitUsd.toFixed(2),
      usedUsd: state.usedUsd.toFixed(4),
      features: (['shortage_list', 'supplier_invoice'] as const).map((feature) => {
        const row = rows.find((x) => x.feature === feature);
        return { feature, requests: Number(row?.n ?? 0), costUsd: Number(row?.cost ?? 0).toFixed(4) };
      }),
    };
    res.json(out);
  });

  return r;
}
