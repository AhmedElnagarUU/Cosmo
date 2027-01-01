import { sql } from 'kysely';
import { sendAlert } from '../core/alert';
import { withTenant, type Db } from '../core/db';

// C-88: every night the stored totals are compared with the documents behind them (C-08, C-09).
// It only reads. A difference is a mistake in the code, so the developer is told, never the wholesaler.

// Each rule returns the rows that break it, so an empty answer is good
export const RULES: Record<string, string> = {
  'the ledger gives the stock of every batch': `
    select b.id, b.batch_number, s.state, s.now, coalesce(m.total, 0) as ledger
    from batches b
    cross join lateral (values ('sellable', b.qty_sellable), ('damaged', b.qty_damaged), ('expired', b.qty_expired), ('held', b.qty_held)) s(state, now)
    left join (select batch_id, stock_state::text as state, sum(quantity_change) as total from stock_movements where batch_id is not null group by 1, 2) m
      on m.batch_id = b.id and m.state = s.state
    where s.now <> coalesce(m.total, 0)`,
  'the stock of a product is the sum of its batches': `
    select p.product_id, p.on_hand_sellable, p.held, sum(b.qty_sellable) as sellable, sum(b.qty_held) as held_in_batches
    from product_stock p left join batches b using (product_id) group by p.product_id
    having p.on_hand_sellable <> coalesce(sum(b.qty_sellable), 0) or p.held <> coalesce(sum(b.qty_held), 0)`,
  'reserved stock is what open orders wait for, with free units': `
    select p.product_id, p.reserved, coalesce(o.n, 0) as open_orders from product_stock p
    left join (select l.product_id, sum(l.current_qty + l.bonus_qty) as n from order_lines l join orders o on o.id = l.order_id
      where o.status in ('placed', 'waiting_for_customer', 'accepted', 'preparing', 'ready') group by 1) o using (product_id)
    where p.reserved <> coalesce(o.n, 0)`,
  'the ledger gives the reserved stock': `
    select p.product_id, p.reserved, sum(m.reserved_change) from product_stock p left join stock_movements m using (product_id)
    group by p.product_id having p.reserved <> coalesce(sum(m.reserved_change), 0)`,
  'an order total is the sum of its lines': `
    select o.id, o.total, o.subtotal, o.discount_total, sum(l.line_total) as lines from orders o join order_lines l on l.order_id = o.id
    group by o.id having o.total <> sum(l.line_total) or o.subtotal - o.discount_total <> o.total`,
  'an invoice is the same as its order, and as its lines': `
    select i.id, i.total, o.total as order_total, coalesce(sum(l.line_total), 0) as lines from invoices i join orders o on o.id = i.order_id
    left join invoice_lines l on l.invoice_id = i.id where i.status <> 'cancelled'
    group by i.id, o.total having i.total <> o.total or i.total <> coalesce(sum(l.line_total), 0)`,
  'what is paid on an invoice is its confirmed payments': `
    select i.id, i.confirmed_paid, coalesce(sum(p.amount), 0) as payments from invoices i
    left join payments p on p.invoice_id = i.id and p.status = 'confirmed' where i.status <> 'cancelled'
    group by i.id having i.confirmed_paid <> coalesce(sum(p.amount), 0)`,
  'the status of an invoice follows the money': `
    select id, status, total, confirmed_paid, return_credit from invoices where status <> 'cancelled' and status::text <>
      case when confirmed_paid + return_credit >= total then 'paid' when confirmed_paid + return_credit = 0 then 'unpaid' else 'partially_paid' end`,
  'every delivered order has one invoice, and a stopped order has none': `
    select o.id, o.status, count(i.id) from orders o left join invoices i on i.order_id = o.id and i.status <> 'cancelled'
    group by o.id having (o.status = 'delivered' and count(i.id) <> 1) or (o.status in ('cancelled', 'rejected') and count(i.id) <> 0)`,
  'nobody returns more than was delivered': `
    select l.id, l.current_qty + l.bonus_qty as delivered, sum(r.quantity) as returned from order_lines l
    join customer_return_lines r on r.order_line_id = l.id join customer_returns c on c.id = r.customer_return_id and c.status <> 'cancelled'
    group by l.id having sum(r.quantity) > l.current_qty + l.bonus_qty`,
  'the picks of a prepared order are exactly the order': `
    select l.id, l.current_qty + l.bonus_qty as need, coalesce(sum(k.quantity), 0) as picked from order_lines l
    join orders o on o.id = l.order_id and o.status in ('ready', 'out_for_delivery', 'delivered') left join picks k on k.order_line_id = l.id
    group by l.id having l.current_qty + l.bonus_qty <> coalesce(sum(k.quantity), 0)`,
};

export async function brokenRules(db: Db, wholesalerId: string): Promise<Record<string, unknown[]>> {
  return withTenant(db, wholesalerId, async (trx) => {
    const out: Record<string, unknown[]> = {};
    for (const [rule, query] of Object.entries(RULES)) {
      const { rows } = await sql.raw(query).execute(trx);
      if (rows.length) out[rule] = rows;
    }
    return out;
  });
}

export async function runTotalsCheck(db: Db, alert = sendAlert): Promise<number> {
  const wholesalers = await db.selectFrom('wholesalers').select(['id', 'login_code']).execute();
  let problems = 0;
  for (const w of wholesalers) {
    for (const [rule, rows] of Object.entries(await brokenRules(db, w.id))) {
      problems++;
      // The rows hold only IDs, quantities, and amounts. The alert leaves our server, so it has none of them.
      console.error(`TOTALS CHECK: wholesaler ${w.login_code}: not true: ${rule} (${rows.length})`, JSON.stringify(rows.slice(0, 20)));
      await alert(`Cosmo: the totals check found a mistake. Look for "TOTALS CHECK" in the log of the API`);
    }
  }
  if (!problems) console.log(`Totals check: ${wholesalers.length} wholesalers, everything adds up`);
  return problems;
}

// The next 03:30 in Egypt, when nobody works. 01:30 UTC is 03:30 or 04:30 there.
export function msUntilNight(now = new Date()): number {
  const next = new Date(now);
  next.setUTCHours(1, 30, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

// Returns a function that stops it
export function scheduleTotalsCheck(db: Db): () => void {
  let timer: NodeJS.Timeout;
  const wait = () => {
    timer = setTimeout(() => {
      runTotalsCheck(db)
        .catch((e) => {
          console.error('Totals check failed', e);
          return sendAlert('Cosmo: the nightly totals check could not run');
        })
        .finally(wait);
    }, msUntilNight());
  };
  wait();
  return () => clearTimeout(timer);
}
