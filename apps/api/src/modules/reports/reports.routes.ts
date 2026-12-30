import { Router } from 'express';
import { sql } from 'kysely';
import { can, fromPiasters, toPiasters } from '@cosmo/shared';
import { allow, requireEmployee } from '../../core/permissions';
import { auth } from '../../core/context';
import { withTenant, type Trx } from '../../core/db';
import { pageOf } from '../../core/http';
import { nearExpiryDate, todayIn } from '../stock/stock.service';
import { supplierBalances } from '../suppliers/suppliers.service';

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

export function reportRoutes(): Router {
  const r = Router();

  // OWN-09: what needs attention today. Each box gets the numbers of its work.
  r.get('/dashboard', requireEmployee, async (req, res) => {
    const ctx = auth(req);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', ctx.wholesalerId).executeTakeFirstOrThrow();
      const today = todayIn(w.time_zone);
      const nearDate = nearExpiryDate(today);
      const orders = (status: string) => n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', status as never));
      const d: Record<string, unknown> = {};

      if (can(ctx, 'orders.follow')) {
        d.ordersToAccept = await orders('placed');
        d.ordersWaitingCustomer = await orders('waiting_for_customer');
        d.ordersWaitingLong = await n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('status', 'in', ['placed', 'waiting_for_customer']).where('reported_to_owner', '=', true));
      }
      if (can(ctx, 'orders.prepare')) {
        d.ordersToPrepare = await n(trx, (t) => t.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('n')).where('status', 'in', ['accepted', 'preparing']));
      }
      if (can(ctx, 'returns.check')) {
        d.goodsToReturn = await n(trx, (t) => t.selectFrom('trip_stops').select((eb) => eb.fn.countAll<string>().as('n')).where('result', '=', 'failed').where('goods_back_confirmed', '=', false));
        d.returnsToCheck = await n(trx, (t) => t.selectFrom('customer_returns').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'requested'));
      }
      if (can(ctx, 'stock.manage')) {
        d.outOfStock = await n(trx, (t) =>
          t.selectFrom('products as p').innerJoin('product_stock as s', 's.product_id', 'p.id').select((eb) => eb.fn.countAll<string>().as('n')).where('p.is_active', '=', true).whereRef('s.on_hand_sellable', '<=', 's.reserved'),
        );
        d.nearExpiry = await n(trx, (t) => t.selectFrom('batches').select((eb) => eb.fn.countAll<string>().as('n')).where('qty_sellable', '>', 0).where('expiry_date', '>=', today).where('expiry_date', '<=', nearDate));
        d.expired = await n(trx, (t) => t.selectFrom('batches').select((eb) => eb.fn.countAll<string>().as('n')).where('qty_expired', '>', 0));
      }
      if (can(ctx, 'trips.plan')) {
        d.ordersReady = await n(trx, (t) =>
          t
            .selectFrom('orders as o')
            .select((eb) => eb.fn.countAll<string>().as('n'))
            .where('o.status', '=', 'ready')
            .where((eb) => eb.not(eb.exists(eb.selectFrom('trip_stops as s').select('s.id').whereRef('s.order_id', '=', 'o.id').where('s.trip_active', '=', true)))),
        );
        d.tripsInProgress = await n(trx, (t) => t.selectFrom('trips').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'in_progress'));
        d.failedDeliveries = await n(trx, (t) => t.selectFrom('trip_stops').select((eb) => eb.fn.countAll<string>().as('n')).where('result', '=', 'failed').where('goods_back_confirmed', '=', false));
      }
      if (can(ctx, 'money.manage')) {
        d.paymentsWaiting = await n(trx, (t) => t.selectFrom('payments').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'waiting'));
        const inv = await trx.selectFrom('invoices').select(['total', 'confirmed_paid', 'return_credit', 'due_date', 'payment_choice']).where('status', 'in', ['unpaid', 'partially_paid']).execute();
        let unpaid = 0;
        let overdue = 0;
        let overdueCount = 0;
        for (const i of inv) {
          const left = toPiasters(i.total) - toPiasters(i.confirmed_paid) - toPiasters(i.return_credit);
          unpaid += left;
          if (i.payment_choice === 'credit' && i.due_date < today && left > 0) {
            overdue += left;
            overdueCount++;
          }
        }
        d.unpaidTotal = fromPiasters(unpaid);
        d.overdueTotal = fromPiasters(overdue);
        d.overdueInvoices = overdueCount;
        const balances = await supplierBalances(trx);
        d.owedToSuppliers = fromPiasters([...balances.values()].reduce((sum, b) => sum + toPiasters(b.balance), 0));
        d.tripsToClose = await n(trx, (t) => t.selectFrom('trips').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'finished'));
        d.leftOverReturns = await n(trx, (t) =>
          t.selectFrom('customer_returns').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'completed').where('left_over', '>', '0').where('left_over_choice', 'is', null),
        );
      }
      if (can(ctx, 'customers.manage')) {
        d.passwordRequests = await n(trx, (t) => t.selectFrom('password_reset_requests').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'waiting'));
      }
      if (can(ctx, 'trips.drive')) {
        d.myTrips = await n(trx, (t) => t.selectFrom('trips').select((eb) => eb.fn.countAll<string>().as('n')).where('delivery_person_id', '=', ctx.userId).where('status', 'in', ['planned', 'in_progress']));
      }
      return d;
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
