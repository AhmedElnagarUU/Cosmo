import { Router } from 'express';
import { confirmPreparationSchema, picksSchema, problemSchema, reduceSchema, solveProblemSchema } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { allow, requireOwner } from '../../core/permissions';
import { auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { param } from '../../core/http';
import { confirmPreparation, preparationView, reduceInPreparation, releasePreparing, savePicks, startPreparing } from './preparation.service';
import { problemsOf, reportProblem, solveProblem } from './problems.service';

// The stock manager prepares orders (C-34). The owner can do it too.
export function preparationRoutes(): Router {
  const r = Router();
  const keeper = allow('orders.prepare');

  r.post('/orders/:id/start-preparing', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await startPreparing(trx, ctx, id);
      return preparationView(trx, ctx, id);
    }));
  });

  r.get('/orders/:id/preparation', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => preparationView(trx, ctx, id)));
  });

  r.put('/orders/:id/lines/:lineId/picks', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const lineId = param(req, 'lineId');
    const input = validate(picksSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await savePicks(trx, ctx, id, lineId, input.picks);
      return preparationView(trx, ctx, id);
    }));
  });

  r.post('/orders/:id/lines/:lineId/reduce', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const lineId = param(req, 'lineId');
    const input = validate(reduceSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await reduceInPreparation(trx, ctx, id, lineId, input);
      return preparationView(trx, ctx, id);
    }));
  });

  r.post('/orders/:id/confirm-preparation', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(confirmPreparationSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, (trx) => confirmPreparation(trx, ctx, id, input.lines));
    res.json({ ok: true });
  });

  r.post('/orders/:id/release-preparing', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    await withTenant(res.locals.db, ctx.wholesalerId, (trx) => releasePreparing(trx, ctx, id));
    res.json({ ok: true });
  });

  // C-111
  r.post('/orders/:id/problems', keeper, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(problemSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await reportProblem(trx, ctx, id, input.reason);
      return { problems: await problemsOf(trx, id) };
    }));
  });

  r.post('/orders/:id/problems/solve', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(solveProblemSchema, req.body);
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await solveProblem(trx, ctx, id, input.problemId);
      return { problems: await problemsOf(trx, id) };
    }));
  });

  return r;
}
