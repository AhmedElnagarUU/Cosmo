import { sql } from 'kysely';
import { fromPiasters, toPiasters, type PayState } from '@cosmo/shared';
import type { Trx } from '../../core/db';
import { todayIn } from '../stock/stock.service';

export interface InvoiceMoney {
  supplierId: string;
  total: string;
  // Payments for this invoice, plus its share of the payments without an invoice and of the returns
  paid: string;
  // Only the payments for this invoice
  linkedPaid: string;
  left: string;
  payState: PayState;
  late: boolean;
}

const none = ['00000000-0000-0000-0000-000000000000'];

// Paid and left of every confirmed invoice, calculated each time and never typed (C-117).
// Payments for an invoice count on it first. The rest (payments without an invoice, and supplier returns)
// fills what is left, the old debt first and then the oldest invoice.
// So the sum of "left" minus the unused money is always the supplier's balance.
export async function supplierInvoices(trx: Trx, wholesalerId: string, supplierIds?: string[]) {
  const zone = (await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', wholesalerId).executeTakeFirstOrThrow()).time_zone;
  const today = todayIn(zone);
  const ids = supplierIds && (supplierIds.length ? supplierIds : none);

  let receipts = trx.selectFrom('receipts').select(['id', 'supplier_id', 'total_amount', 'due_date']).where('status', '=', 'confirmed');
  let payments = trx.selectFrom('supplier_payments').select(['supplier_id', 'receipt_id', sql<string>`sum(amount)::text`.as('amount')]).where('cancelled_at', 'is', null);
  let returns = trx.selectFrom('supplier_returns').select(['supplier_id', sql<string>`sum(total_value)::text`.as('amount')]).where('status', '=', 'confirmed');
  if (ids) {
    receipts = receipts.where('supplier_id', 'in', ids);
    payments = payments.where('supplier_id', 'in', ids);
    returns = returns.where('supplier_id', 'in', ids);
  }
  const invoices = await receipts
    .orderBy('is_old_debt', 'desc')
    .orderBy(sql`coalesce(supplier_invoice_date, (confirmed_at at time zone ${zone})::date)`)
    .orderBy('confirmed_at')
    .orderBy('id')
    .execute();

  const linked = new Map<string, number>();
  const pool = new Map<string, number>();
  const add = (to: Map<string, number>, key: string, amount: string) => to.set(key, (to.get(key) ?? 0) + toPiasters(amount));
  for (const p of await payments.groupBy(['supplier_id', 'receipt_id']).execute()) {
    if (p.receipt_id) add(linked, p.receipt_id, p.amount);
    else add(pool, p.supplier_id, p.amount);
  }
  for (const r of await returns.groupBy('supplier_id').execute()) add(pool, r.supplier_id, r.amount);

  const out = new Map<string, InvoiceMoney>();
  for (const i of invoices) {
    const total = toPiasters(i.total_amount);
    const own = linked.get(i.id) ?? 0;
    const share = Math.min(pool.get(i.supplier_id) ?? 0, Math.max(0, total - own));
    pool.set(i.supplier_id, (pool.get(i.supplier_id) ?? 0) - share);
    const paid = own + share;
    const left = Math.max(0, total - paid);
    out.set(i.id, {
      supplierId: i.supplier_id,
      total: fromPiasters(total),
      paid: fromPiasters(paid),
      linkedPaid: fromPiasters(own),
      left: fromPiasters(left),
      payState: left === 0 ? 'paid' : paid === 0 ? 'unpaid' : 'partly_paid',
      late: left > 0 && i.due_date !== null && i.due_date < today,
    });
  }
  return out;
}

export async function lateSupplierInvoices(trx: Trx, wholesalerId: string) {
  return [...(await supplierInvoices(trx, wholesalerId)).values()].filter((x) => x.late).length;
}

// The same fields for every place that shows an invoice. A draft has nothing to pay yet.
export const moneyFields = (m: InvoiceMoney | undefined) => ({
  paid: m?.paid ?? null,
  left: m?.left ?? null,
  payState: m?.payState ?? null,
  late: m?.late ?? false,
});

export async function supplierPayments(trx: Trx, filter: { supplierId: string } | { receiptId: string }, limit?: number) {
  let q = trx
    .selectFrom('supplier_payments as p')
    .leftJoin('employees as e', 'e.user_id', 'p.recorded_by')
    .leftJoin('receipts as r', 'r.id', 'p.receipt_id')
    .select(['p.id', 'p.amount', 'p.method', 'p.paid_on', 'p.reference', 'p.cancelled_at', 'p.cancel_reason', 'p.receipt_id', 'r.receipt_number', 'e.name']);
  q = 'supplierId' in filter ? q.where('p.supplier_id', '=', filter.supplierId) : q.where('p.receipt_id', '=', filter.receiptId);
  if (limit) q = q.limit(limit);
  const rows = await q.orderBy('p.paid_on', 'desc').orderBy('p.created_at', 'desc').execute();
  return rows.map((x) => ({
    id: x.id,
    amount: x.amount,
    method: x.method,
    paidOn: x.paid_on,
    reference: x.reference,
    by: x.name,
    receiptId: x.receipt_id,
    receiptNumber: x.receipt_number,
    cancelledAt: x.cancelled_at,
    cancelReason: x.cancel_reason,
  }));
}
