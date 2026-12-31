import { Router } from 'express';
import { checkReturnSchema, createReturnSchema, leftOverSchema, refundSchema } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { allow, customerOr } from '../../core/permissions';
import { auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { param } from '../../core/http';
import { todayIn } from '../stock/stock.service';
import { cancelReturn, checkReturn, chooseLeftOver, collectBy, createReturn, expiredToCollect, loadReturn, recordRefund } from './returns.service';

export function returnRoutes(): Router {
  const r = Router();

  r.get('/returns', customerOr('returns.view'), async (req, res) => {
    const ctx = auth(req);
    const { rows, zone } = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const zone = (await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow()).time_zone;
      let q = trx
        .selectFrom('customer_returns as r')
        .innerJoin('customers as c', 'c.id', 'r.customer_id')
        .innerJoin('orders as o', 'o.id', 'r.order_id')
        .select(['r.id', 'r.return_number', 'r.status', 'r.source', 'r.reason', 'r.credit_amount', 'r.left_over', 'r.left_over_choice', 'r.created_at', 'c.business_name', 'o.order_number']);
      if (ctx.userType === 'customer') q = q.where('r.customer_id', '=', ctx.customerId!);
      const st = req.query.status;
      if (st === 'requested' || st === 'completed' || st === 'cancelled') q = q.where('r.status', '=', st);
      // Completed, and nobody chose what happens with the rest of the money
      if (req.query.toSettle === '1') q = q.where('r.status', '=', 'completed').where('r.left_over', '>', '0').where('r.left_over_choice', 'is', null);
      if (req.query.collectSoon === '1') q = q.where('r.id', 'in', expiredToCollect(trx, zone, todayIn(zone)));
      return { zone, rows: await q.orderBy('r.created_at', 'desc').limit(200).execute() };
    });
    res.json({
      items: rows.map((x) => ({ id: x.id, returnNumber: x.return_number, status: x.status, source: x.source, creditAmount: x.credit_amount, leftOver: x.left_over, leftOverChoice: x.left_over_choice, createdAt: x.created_at, customerName: x.business_name, orderNumber: x.order_number, ...(ctx.userType === 'employee' && { collectBy: collectBy(x, zone) }) })),
    });
  });

  r.get('/returns/:id', customerOr('returns.view'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => loadReturn(trx, ctx, id)));
  });

  // C-62: only employees create returns
  r.post('/returns', allow('returns.start'), async (req, res) => {
    const ctx = auth(req);
    const input = validate(createReturnSchema, req.body);
    res.status(201).json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => loadReturn(trx, ctx, await createReturn(trx, ctx, input))));
  });

  r.post('/returns/:id/check', allow('returns.check'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(checkReturnSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await checkReturn(trx, ctx, id, input.lines);
      return loadReturn(trx, ctx, id);
    }));
  });

  r.post('/returns/:id/cancel', allow('returns.start'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await cancelReturn(trx, ctx, id);
      return loadReturn(trx, ctx, id);
    }));
  });

  r.post('/returns/:id/left-over', allow('money.manage'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(leftOverSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await chooseLeftOver(trx, ctx, id, input.choice);
      return loadReturn(trx, ctx, id);
    }));
  });

  r.post('/returns/:id/refund', allow('money.manage'), async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(refundSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await recordRefund(trx, ctx, id, input);
      return loadReturn(trx, ctx, id);
    }));
  });

  return r;
}
