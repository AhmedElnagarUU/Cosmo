import type { Trx } from '../../core/db';
import type { AuthContext } from '../../core/context';
import { errors } from '../../core/errors';
import { logActivity } from '../../core/activity';
import { notify, peopleWho, signed, theOwner } from '../../core/notifications';
import { lockPreparing } from './preparation.service';

// C-111: a problem is a message to the managers, the people with "Orders". It does not stop the order.

export async function problemsOf(trx: Trx, orderId: string) {
  const rows = await trx
    .selectFrom('order_problems as p')
    .leftJoin('employees as r', 'r.user_id', 'p.reported_by')
    .leftJoin('employees as s', 's.user_id', 'p.solved_by')
    .select(['p.id', 'p.reason', 'p.reported_at', 'p.solved_at', 'r.name as reported_by', 's.name as solved_by'])
    .where('p.order_id', '=', orderId)
    .orderBy('p.reported_at')
    .execute();
  return rows.map((p) => ({ id: p.id, reason: p.reason, by: p.reported_by, at: p.reported_at, solvedBy: p.solved_by, solvedAt: p.solved_at }));
}

// Orders with a problem that is not solved yet. In a cancelled order there is nothing left to solve.
export const withOpenProblem = (trx: Trx) =>
  trx
    .selectFrom('order_problems as p')
    .innerJoin('orders as po', 'po.id', 'p.order_id')
    .select('p.order_id')
    .where('p.solved_at', 'is', null)
    .where('po.status', 'not in', ['cancelled', 'rejected']);

// STK-21: only the person who prepares the order now
export async function reportProblem(trx: Trx, ctx: AuthContext, orderId: string, reason: string) {
  const o = await lockPreparing(trx, ctx, orderId);
  const added = await trx
    .insertInto('order_problems')
    .values({ wholesaler_id: ctx.wholesalerId, order_id: orderId, reason, reported_by: ctx.userId })
    .onConflict((c) => c.columns(['order_id', 'reason']).where('solved_at', 'is', null).doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!added) return;
  await logActivity(trx, ctx, { action: 'order_problem_reported', entityType: 'order', entityId: orderId, reason, details: { number: o.order_number }, important: true });
  // Without another manager, the owner is the manager
  const managers = await peopleWho(trx, 'orders.decide', ctx.userId);
  await notify(trx, ctx.wholesalerId, managers.length ? managers : await theOwner(trx, ctx.userId), {
    type: 'order_problem',
    title: { en: `There is a problem in order ${o.order_number}`, ar: `توجد مشكلة في الطلب ${o.order_number}` },
    body: await signed(trx, ctx.userId, { en: reason, ar: reason }),
    entityType: 'order',
    entityId: orderId,
  });
}

// STK-22: a manager says that it is solved, and the person who reported it is told
export async function solveProblem(trx: Trx, ctx: AuthContext, orderId: string, problemId: string) {
  const p = await trx.selectFrom('order_problems').selectAll().where('id', '=', problemId).where('order_id', '=', orderId).forUpdate().executeTakeFirst();
  if (!p) throw errors.notFound();
  if (p.solved_at) return;
  await trx.updateTable('order_problems').set({ solved_by: ctx.userId, solved_at: new Date() }).where('id', '=', p.id).execute();
  const o = await trx.selectFrom('orders').select('order_number').where('id', '=', orderId).executeTakeFirstOrThrow();
  await logActivity(trx, ctx, { action: 'order_problem_solved', entityType: 'order', entityId: orderId, reason: p.reason, details: { number: o.order_number } });
  if (p.reported_by === ctx.userId) return;
  await notify(trx, ctx.wholesalerId, [p.reported_by], {
    type: 'order_problem_solved',
    title: { en: `The problem in order ${o.order_number} is solved`, ar: `تم حل مشكلة الطلب ${o.order_number}` },
    body: { en: p.reason, ar: p.reason },
    entityType: 'order',
    entityId: orderId,
  });
}
