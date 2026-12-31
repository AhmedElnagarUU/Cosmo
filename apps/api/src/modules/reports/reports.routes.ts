import { Router } from 'express';
import { sql } from 'kysely';
import { can, fromPiasters, LATE_STATUSES, toPiasters, type Action, type OrderStatus } from '@cosmo/shared';
import { allow, requireEmployee } from '../../core/permissions';
import { auth } from '../../core/context';
import { withTenant, type Trx } from '../../core/db';
import { pageOf } from '../../core/http';
import { nearExpiryDate, todayIn } from '../stock/stock.service';
import { expiredToCollect } from '../returns/returns.service';
import { withOpenProblem } from '../preparation/problems.service';
import { lateSupplierInvoices } from '../suppliers/supplier-invoices.service';

async function n(trx: Trx, build: (t: Trx) => { executeTakeFirst: () => Promise<{ n: string | number | bigint } | undefined> }) {
  return Number((await build(trx).executeTakeFirst())?.n ?? 0);
}

const dateParam = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// The number or name of what each line of the log is about
async function namesOf(trx: Trx, rows: Array<{ entity_type: string; entity_id: string | null }>, en: boolean) {
  const ids = (type: string) => [...new Set(rows.filter((r) => r.entity_type === type && r.entity_id).map((r) => r.entity_id!))];
  const find = {
    order: (x: string[]) => trx.selectFrom('orders').select(['id', 'order_number as label']).where('id', 'in', x).execute(),
    trip: (x: string[]) => trx.selectFrom('trips').select(['id', 'trip_number as label']).where('id', 'in', x).execute(),
    product: (x: string[]) => trx.selectFrom('products').select(['id', en ? 'name_en as label' : 'name_ar as label']).where('id', 'in', x).execute(),
    customer: (x: string[]) => trx.selectFrom('customers').select(['id', 'business_name as label']).where('id', 'in', x).execute(),
    employee: (x: string[]) => trx.selectFrom('employees').select(['id', 'name as label']).where('id', 'in', x).execute(),
    supplier: (x: string[]) => trx.selectFrom('suppliers').select(['id', 'name as label']).where('id', 'in', x).execute(),
    invoice: (x: string[]) => trx.selectFrom('invoices').select(['id', 'invoice_number as label']).where('id', 'in', x).execute(),
    payment: (x: string[]) => trx.selectFrom('payments as p').innerJoin('customers as c', 'c.id', 'p.customer_id').select(['p.id', 'c.business_name as label']).where('p.id', 'in', x).execute(),
    receipt: (x: string[]) => trx.selectFrom('receipts').select(['id', 'receipt_number as label']).where('id', 'in', x).execute(),
    customer_return: (x: string[]) => trx.selectFrom('customer_returns').select(['id', 'return_number as label']).where('id', 'in', x).execute(),
    supplier_return: (x: string[]) => trx.selectFrom('supplier_returns').select(['id', 'return_number as label']).where('id', 'in', x).execute(),
  };
  const names = new Map<string, string | null>();
  for (const [type, load] of Object.entries(find)) {
    const wanted = ids(type);
    if (wanted.length) for (const row of await load(wanted)) names.set(row.id, row.label);
  }
  return names;
}

// OWN-19: what a new owner does before the first order. null after it.
async function startSteps(trx: Trx) {
  const has = async (table: 'orders' | 'working_hours' | 'products' | 'customers') => (await trx.selectFrom(table).select(sql`1`.as('x')).limit(1).executeTakeFirst()) !== undefined;
  if (await has('orders')) return null;
  return {
    hours: await has('working_hours'),
    products: await has('products'),
    customers: await has('customers'),
    // The owner is one of them
    employees: (await trx.selectFrom('employees').select('user_id').limit(2).execute()).length > 1,
  };
}

export function reportRoutes(): Router {
  const r = Router();

  // HOME-01, OWN-09: the work that waits for this person, the most urgent first. Nothing with zero is sent.
  // Each line uses the same rule as the list it opens (tests/home.test.ts compares them).
  r.get('/dashboard', requireEmployee, async (req, res) => {
    const ctx = auth(req);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow();
      const today = todayIn(w.time_zone);
      const todo: Array<{ key: string; count: number }> = [];
      const line = async (key: string, action: Action, count: () => Promise<number>) => {
        const number = can(ctx, action) ? await count() : 0;
        if (number) todo.push({ key, count: number });
      };
      const orders = (...statuses: OrderStatus[]) => n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('status', 'in', statuses));
      const returns = () => trx.selectFrom('customer_returns').select((eb) => eb.fn.countAll<string>().as('n'));
      const batches = () => trx.selectFrom('batches').select((eb) => eb.fn.countAll<string>().as('n'));
      const unpaid = () => trx.selectFrom('invoices').where('status', 'in', ['unpaid', 'partially_paid']);

      // Problems. First what someone asks a manager to solve (C-111).
      await line('orderProblems', 'orders.decide', () => n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('id', 'in', withOpenProblem(trx))));
      await line('lateOrders', 'orders.follow', () =>
        n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('status', 'in', LATE_STATUSES).where('reported_to_owner', '=', true)),
      );
      await line('failedDeliveries', 'goodsBack.list', () =>
        n(trx, (t) => t.selectFrom('trip_stops').select((eb) => eb.fn.countAll<string>().as('n')).where('result', '=', 'failed').where('goods_back_confirmed', '=', false)),
      );
      // C-114: expired goods that must be collected soon, or are late
      await line('expiredReturns', 'returns.check', () => n(trx, () => returns().where('id', 'in', expiredToCollect(trx, w.time_zone, today))));
      await line('overdueInvoices', 'money.manage', () =>
        n(trx, () => unpaid().select((eb) => eb.fn.countAll<string>().as('n')).where('payment_choice', '=', 'credit').where('due_date', '<', today)),
      );
      // C-118
      await line('lateSupplierInvoices', 'money.manage', () => lateSupplierInvoices(trx, ctx.wholesalerId));
      // Then the work, in the order of the day
      await line('acceptOrders', 'orders.decide', () => orders('placed'));
      await line('newPasswords', 'customers.manage', () =>
        n(trx, (t) => {
          const q = t.selectFrom('password_reset_requests as p').innerJoin('users as u', 'u.id', 'p.user_id').select((eb) => eb.fn.countAll<string>().as('n')).where('p.status', '=', 'waiting');
          return ctx.isOwner ? q : q.where('u.user_type', '=', 'customer');
        }),
      );
      await line('prepareOrders', 'orders.prepare', () => orders('accepted', 'preparing'));
      await line('planOrders', 'trips.plan', () =>
        n(trx, (t) =>
          t
            .selectFrom('orders as o')
            .select((eb) => eb.fn.countAll<string>().as('n'))
            .where('o.status', '=', 'ready')
            .where((eb) => eb.not(eb.exists(eb.selectFrom('trip_stops as s').select('s.id').whereRef('s.order_id', '=', 'o.id').where('s.trip_active', '=', true)))),
        ),
      );
      await line('driveTrips', 'trips.drive', () =>
        n(trx, (t) => t.selectFrom('trips').select((eb) => eb.fn.countAll<string>().as('n')).where('delivery_person_id', '=', ctx.userId).where('status', 'in', ['planned', 'in_progress'])),
      );
      await line('checkCash', 'money.manage', () => n(trx, (t) => t.selectFrom('trips').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'finished')));
      await line('confirmPayments', 'money.manage', () => n(trx, (t) => t.selectFrom('payments').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'waiting')));
      await line('checkReturns', 'returns.check', () => n(trx, () => returns().where('status', '=', 'requested')));
      await line('settleReturns', 'money.manage', () => n(trx, () => returns().where('status', '=', 'completed').where('left_over', '>', '0').where('left_over_choice', 'is', null)));
      await line('expired', 'stock.manage', () => n(trx, () => batches().where('expiry_date', '<', today).where((eb) => eb.or([eb('qty_sellable', '>', 0), eb('qty_expired', '>', 0)]))));
      await line('nearExpiry', 'stock.manage', () => n(trx, () => batches().where('qty_sellable', '>', 0).where('expiry_date', '>=', today).where('expiry_date', '<=', nearExpiryDate(today))));
      await line('outOfStock', 'stock.manage', () =>
        n(trx, (t) =>
          t.selectFrom('products as p').innerJoin('product_stock as s', 's.product_id', 'p.id').select((eb) => eb.fn.countAll<string>().as('n')).where('p.is_active', '=', true).whereRef('s.on_hand_sellable', '<=', 's.reserved'),
        ),
      );
      if (!ctx.isOwner) return { todo };

      // Two amounts for the owner: the sales report of today, and what is left on the unpaid invoices
      const sales = await trx.selectFrom('invoices').select(sql<string>`coalesce(sum(total), 0)::text`.as('amount')).where('status', '<>', 'cancelled').where('order_id', 'is not', null).where('invoice_date', '=', today).executeTakeFirstOrThrow();
      const left = await unpaid().select(sql<string>`coalesce(sum(total - confirmed_paid - return_credit), 0)::text`.as('amount')).executeTakeFirstOrThrow();
      return { todo, start: await startSteps(trx), today: { date: today, sales: fromPiasters(toPiasters(sales.amount)), unpaid: fromPiasters(toPiasters(left.amount)) } };
    });
    res.json(out);
  });

  // OWN-10: who did what and when (C-30), for the owner and people with the "Activity log" box
  r.get('/activity', allow('activity.view'), async (req, res) => {
    const ctx = auth(req);
    const { page, limit, offset } = pageOf(req);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const zone = (await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow()).time_zone;
      let q = trx
        .selectFrom('activity_log as a')
        .leftJoin('employees as e', 'e.user_id', 'a.user_id')
        .leftJoin('customers as c', 'c.user_id', 'a.user_id')
        .select(['a.id', 'a.action', 'a.entity_type', 'a.entity_id', 'a.reason', 'a.details', 'a.is_important', 'a.created_at', 'a.user_id', 'e.name as employee_name', 'c.business_name']);
      if (typeof req.query.userId === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.userId)) q = q.where('a.user_id', '=', req.query.userId);
      if (typeof req.query.type === 'string' && /^[a-z_]{1,40}$/.test(req.query.type)) q = q.where('a.entity_type', '=', req.query.type);
      if (req.query.important === '1') q = q.where('a.is_important', '=', true);
      const from = dateParam(req.query.from);
      const to = dateParam(req.query.to);
      if (from) q = q.where(sql`(a.created_at at time zone ${zone})::date`, '>=', from);
      if (to) q = q.where(sql`(a.created_at at time zone ${zone})::date`, '<=', to);
      const rows = await q.orderBy('a.created_at', 'desc').orderBy('a.id').limit(limit).offset(offset).execute();
      const people = await trx.selectFrom('employees').select(['user_id as userId', 'name']).orderBy('name').execute();
      return { rows, people, about: await namesOf(trx, rows, req.lang === 'en') };
    });
    res.json({
      // Everyone who can be chosen in the filter
      people: out.people,
      items: out.rows.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id,
        // Which order, product, or person it was about, as people know it
        about: (a.entity_id && out.about.get(a.entity_id)) || null,
        reason: a.reason,
        details: a.details,
        important: a.is_important,
        at: a.created_at,
        userId: a.user_id,
        by: a.employee_name ?? a.business_name ?? null,
      })),
      page,
      limit,
    });
  });

  // OWN-12: sales by period, product, or customer, from invoices
  r.get('/reports/sales', allow('reports.sales'), async (req, res) => {
    const ctx = auth(req);
    const by = req.query.by === 'product' || req.query.by === 'customer' ? req.query.by : 'day';
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const today = todayIn((await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow()).time_zone);
      const from = dateParam(req.query.from) ?? today.slice(0, 8) + '01';
      const to = dateParam(req.query.to) ?? today;
      let rows: Array<{ key: string; label: string; labelEn?: string; amount: string; quantity?: number; invoices?: number }>;
      if (by === 'product') {
        const r1 = await trx
          .selectFrom('invoice_lines as l')
          .innerJoin('invoices as i', 'i.id', 'l.invoice_id')
          .select(['l.product_id', 'l.product_name_ar', 'l.product_name_en', sql<string>`sum(l.line_total)::text`.as('amount'), sql<string>`sum(l.quantity)::text`.as('qty')])
          .where('i.status', '<>', 'cancelled')
          .where('l.is_bonus', '=', false)
          .where('i.invoice_date', '>=', from)
          .where('i.invoice_date', '<=', to)
          .groupBy(['l.product_id', 'l.product_name_ar', 'l.product_name_en'])
          .orderBy(sql`sum(l.line_total)`, 'desc')
          .limit(200)
          .execute();
        rows = r1.map((x) => ({ key: x.product_id, label: x.product_name_ar, labelEn: x.product_name_en, amount: fromPiasters(toPiasters(x.amount)), quantity: Number(x.qty) }));
      } else if (by === 'customer') {
        const r1 = await trx
          .selectFrom('invoices as i')
          .innerJoin('customers as c', 'c.id', 'i.customer_id')
          .select(['c.id', 'c.business_name', sql<string>`sum(i.total)::text`.as('amount'), sql<string>`count(*)::text`.as('invoices')])
          .where('i.status', '<>', 'cancelled')
          .where('i.order_id', 'is not', null) // An old debt is not a sale (C-112)
          .where('i.invoice_date', '>=', from)
          .where('i.invoice_date', '<=', to)
          .groupBy(['c.id', 'c.business_name'])
          .orderBy(sql`sum(i.total)`, 'desc')
          .limit(200)
          .execute();
        rows = r1.map((x) => ({ key: x.id, label: x.business_name, amount: fromPiasters(toPiasters(x.amount)), invoices: Number(x.invoices) }));
      } else {
        const r1 = await trx
          .selectFrom('invoices')
          .select(['invoice_date', sql<string>`sum(total)::text`.as('amount'), sql<string>`count(*)::text`.as('invoices')])
          .where('status', '<>', 'cancelled')
          .where('order_id', 'is not', null)
          .where('invoice_date', '>=', from)
          .where('invoice_date', '<=', to)
          .groupBy('invoice_date')
          .orderBy('invoice_date')
          .execute();
        rows = r1.map((x) => ({ key: x.invoice_date, label: x.invoice_date, amount: fromPiasters(toPiasters(x.amount)), invoices: Number(x.invoices) }));
      }
      const returns = await trx
        .selectFrom('customer_returns')
        .select(sql<string>`coalesce(sum(credit_amount), 0)::text`.as('n'))
        .where('status', '=', 'completed')
        .where(sql`completed_at::date`, '>=', from)
        .where(sql`completed_at::date`, '<=', to)
        .executeTakeFirst();
      const total = rows.reduce((s, x) => s + toPiasters(x.amount), 0);
      return { by, from, to, rows, total: fromPiasters(total), returns: fromPiasters(toPiasters(returns?.n ?? '0')), net: fromPiasters(total - toPiasters(returns?.n ?? '0')) };
    });
    res.json(out);
  });

  // OWN-12: what the sellable stock is worth at cost
  r.get('/reports/stock-value', allow('reports.stockValue'), async (req, res) => {
    const ctx = auth(req);
    const rows = await withTenant(res.locals.db, ctx.wholesalerId, (trx) =>
      trx
        .selectFrom('products as p')
        .innerJoin('product_stock as s', 's.product_id', 'p.id')
        .select(['p.id', 'p.name_ar', 'p.name_en', 'p.cost_price', 'p.selling_price', 's.on_hand_sellable'])
        .where('s.on_hand_sellable', '>', 0)
        .orderBy(sql`p.cost_price * s.on_hand_sellable desc nulls last`)
        .execute(),
    );
    let cost = 0;
    let selling = 0;
    let withoutCost = 0;
    const items = rows.map((p) => {
      // A cost that is not known is not counted as 0. The answer says how many products are missing (C-66).
      const c = p.cost_price === null ? null : toPiasters(p.cost_price) * p.on_hand_sellable;
      const s = toPiasters(p.selling_price) * p.on_hand_sellable;
      if (c === null) withoutCost++;
      else cost += c;
      selling += s;
      return { id: p.id, nameAr: p.name_ar, nameEn: p.name_en, quantity: p.on_hand_sellable, costValue: c === null ? null : fromPiasters(c), sellingValue: fromPiasters(s) };
    });
    res.json({ items, costValue: fromPiasters(cost), sellingValue: fromPiasters(selling), withoutCost });
  });

  return r;
}
