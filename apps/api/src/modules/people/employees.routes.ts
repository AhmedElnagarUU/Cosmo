import { Router } from 'express';
import { BOXES, createEmployeeSchema, normalizeSearch, sortBoxes, updateEmployeeSchema, type Box } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { requireOwner } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant, type Trx } from '../../core/db';
import { logActivity } from '../../core/activity';
import { errors } from '../../core/errors';
import { param } from '../../core/http';
import { deleteSessionsOf } from '../../core/auth';
import { createUser, resetToTemporaryPassword } from './people.service';

async function saveBoxes(trx: Trx, wholesalerId: string, employeeId: string, boxes: Box[]) {
  await trx.deleteFrom('employee_boxes').where('employee_id', '=', employeeId).execute();
  await trx
    .insertInto('employee_boxes')
    .values(sortBoxes(boxes).map((box) => ({ employee_id: employeeId, box, wholesaler_id: wholesalerId })))
    .execute();
}

// C-123: the activity log and the orders show people by name, so two people never have the same one.
// Employees who left count too: their work is still in the history.
async function nameIsFree(trx: Trx, name: string, exceptId?: string) {
  const others = await trx.selectFrom('employees').select(['id', 'name']).execute();
  if (others.some((e) => e.id !== exceptId && normalizeSearch(e.name) === normalizeSearch(name))) {
    throw errors.rule(
      { en: 'Another employee has this name. Add a third name', ar: 'يوجد موظف آخر بنفس الاسم. أضف اسماً ثالثاً' },
      { field: 'name' },
    );
  }
}

async function loadEmployee(trx: Trx, id: string) {
  const e = await trx
    .selectFrom('employees as e')
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .select(['e.id', 'e.name', 'e.is_owner', 'e.user_id', 'u.phone', 'u.is_active', 'u.last_login_at', 'u.must_change_password', 'e.created_at'])
    .where('e.id', '=', id)
    .executeTakeFirst();
  if (!e) throw errors.notFound();
  const boxes = (await trx.selectFrom('employee_boxes').select('box').where('employee_id', '=', id).execute()).map((r) => r.box);
  return {
    id: e.id,
    userId: e.user_id,
    name: e.name,
    phone: e.phone,
    isOwner: e.is_owner,
    boxes: e.is_owner ? [...BOXES] : sortBoxes(boxes),
    isActive: e.is_active,
    mustChangePassword: e.must_change_password,
    lastLoginAt: e.last_login_at,
    createdAt: e.created_at,
  };
}

export function employeeRoutes(): Router {
  const r = Router();

  r.get('/employees', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const items = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const rows = await trx
        .selectFrom('employees as e')
        .innerJoin('users as u', 'u.id', 'e.user_id')
        .select(['e.id', 'e.name', 'e.is_owner', 'u.phone', 'u.is_active', 'u.last_login_at'])
        .orderBy('e.is_owner', 'desc')
        .orderBy('u.is_active', 'desc')
        .orderBy('e.name')
        .execute();
      const boxes = await trx.selectFrom('employee_boxes').select(['employee_id', 'box']).execute();
      return rows.map((e) => ({
        id: e.id,
        name: e.name,
        phone: e.phone,
        isActive: e.is_active,
        lastLoginAt: e.last_login_at,
        isOwner: e.is_owner,
        boxes: e.is_owner ? [...BOXES] : sortBoxes(boxes.filter((x) => x.employee_id === e.id).map((x) => x.box)),
      }));
    });
    res.json({ items, page: 1, limit: items.length, total: items.length });
  });

  r.get('/employees/:id', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => loadEmployee(trx, id)));
  });

  // OWN-01: name, phone, and boxes. The answer holds the temporary password, shown once.
  r.post('/employees', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const input = validate(createEmployeeSchema, req.body);
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await nameIsFree(trx, input.name);
      const { userId, temporaryPassword } = await createUser(trx, ctx.wholesalerId, input.phone, 'employee');
      const employee = await trx
        .insertInto('employees')
        .values({ wholesaler_id: ctx.wholesalerId, user_id: userId, name: input.name })
        .returning('id')
        .executeTakeFirstOrThrow();
      await saveBoxes(trx, ctx.wholesalerId, employee.id, input.boxes);
      await logActivity(trx, actorOf(ctx), {
        action: 'employee_created',
        entityType: 'employee',
        entityId: employee.id,
        details: { name: input.name, boxes: sortBoxes(input.boxes) },
      });
      return { employee: await loadEmployee(trx, employee.id), temporaryPassword };
    });
    res.status(201).json(result);
  });

  r.patch('/employees/:id', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(updateEmployeeSchema, req.body);
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const before = await loadEmployee(trx, id);
      if (input.name !== undefined) {
        await nameIsFree(trx, input.name, id);
        await trx.updateTable('employees').set({ name: input.name }).where('id', '=', id).execute();
      }
      if (input.boxes !== undefined) {
        // C-108: the owner has every box, and nobody can change that
        if (before.isOwner) throw errors.rule({ en: "The owner's access cannot be changed", ar: 'لا يمكن تغيير صلاحيات المالك' }, { field: 'boxes' });
        // The new boxes work on the next request, because boxes are read with each session
        await saveBoxes(trx, ctx.wholesalerId, id, input.boxes);
      }
      const after = await loadEmployee(trx, id);
      await logActivity(trx, actorOf(ctx), {
        action: 'employee_changed',
        entityType: 'employee',
        entityId: id,
        details: { before: { name: before.name, boxes: before.boxes }, after: { name: after.name, boxes: after.boxes } },
      });
      return after;
    });
    res.json(result);
  });

  // A deactivated employee cannot log in, and is logged out at once (OWN-01, C-90)
  r.post('/employees/:id/deactivate', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const e = await loadEmployee(trx, id);
      // Only the owner can send this, so this also keeps the owner active (C-108)
      if (e.id === ctx.employeeId) {
        throw errors.rule({ en: 'You cannot deactivate your own account', ar: 'لا يمكنك إيقاف حسابك' });
      }
      await trx.updateTable('users').set({ is_active: false }).where('id', '=', e.userId).execute();
      await deleteSessionsOf(trx, e.userId);
      await logActivity(trx, actorOf(ctx), { action: 'employee_deactivated', entityType: 'employee', entityId: id, details: { name: e.name } });
      return loadEmployee(trx, id);
    });
    res.json(result);
  });

  r.post('/employees/:id/activate', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const e = await loadEmployee(trx, id);
      await trx.updateTable('users').set({ is_active: true }).where('id', '=', e.userId).execute();
      await logActivity(trx, actorOf(ctx), { action: 'employee_activated', entityType: 'employee', entityId: id, details: { name: e.name } });
      return loadEmployee(trx, id);
    });
    res.json(result);
  });

  r.post('/employees/:id/reset-password', requireOwner, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const e = await loadEmployee(trx, id);
      if (e.id === ctx.employeeId) {
        throw errors.rule({ en: 'Use "change password" for your own account', ar: 'استخدم "تغيير كلمة المرور" لحسابك' });
      }
      const temporaryPassword = await resetToTemporaryPassword(trx, e.userId, ctx.userId);
      await logActivity(trx, actorOf(ctx), { action: 'employee_password_reset', entityType: 'employee', entityId: id, details: { name: e.name } });
      return { temporaryPassword, phone: e.phone, name: e.name };
    });
    res.json(result);
  });

  return r;
}
