import { sql } from 'kysely';
import { comparableInvoiceNumber, comparableName, fromPiasters, toPiasters, type PAYMENT_METHODS } from '@cosmo/shared';
import type { Trx } from '../../core/db';
import { AppError, errors } from '../../core/errors';
import { logActivity, type Actor } from '../../core/activity';
import { notify, theOwner, signed } from '../../core/notifications';
import { nextNumber } from '../../core/numbers';
import { sameMoney } from '../catalog/products.service';
import { rememberNames } from '../matching/matching.service';
import { batchByNumber, receiveIntoBatch, removeForSupplierReturn, todayIn } from '../stock/stock.service';
import { moneyFields, supplierInvoices, supplierPayments } from './supplier-invoices.service';
import type { SupplierReturnReason } from '../../core/schema';

// A supplier's balance is calculated, never typed (idea 9 of the database design):
// confirmed receipts - confirmed supplier returns - payments that are not cancelled
export async function supplierBalances(trx: Trx, supplierIds?: string[]) {
  let q = trx
    .selectFrom('suppliers as s')
    .select((eb) => [
      's.id',
      eb
        .selectFrom('receipts as r')
        .select(sql<string>`coalesce(sum(r.total_amount), 0)::text`.as('v'))
        .whereRef('r.supplier_id', '=', 's.id')
        .where('r.status', '=', 'confirmed')
        .as('purchases'),
      eb
        .selectFrom('supplier_returns as x')
        .select(sql<string>`coalesce(sum(x.total_value), 0)::text`.as('v'))
        .whereRef('x.supplier_id', '=', 's.id')
        .where('x.status', '=', 'confirmed')
        .as('returns'),
      eb
        .selectFrom('supplier_payments as p')
        .select(sql<string>`coalesce(sum(p.amount), 0)::text`.as('v'))
        .whereRef('p.supplier_id', '=', 's.id')
        .where('p.cancelled_at', 'is', null)
        .as('paid'),
    ]);
  if (supplierIds) q = q.where('s.id', 'in', supplierIds.length ? supplierIds : ['00000000-0000-0000-0000-000000000000']);
  const rows = await q.execute();
  return new Map(
    rows.map((r) => {
      const purchases = toPiasters(r.purchases ?? '0');
      const returns = toPiasters(r.returns ?? '0');
      const paid = toPiasters(r.paid ?? '0');
      return [
        r.id,
        {
          purchases: fromPiasters(purchases),
          returns: fromPiasters(returns),
          paid: fromPiasters(paid),
          balance: fromPiasters(purchases - returns - paid),
        },
      ];
    }),
  );
}

async function activeSupplier(trx: Trx, id: string) {
  const s = await trx.selectFrom('suppliers').select(['id', 'name', 'is_active']).where('id', '=', id).executeTakeFirst();
  if (!s) throw errors.notFound();
  if (!s.is_active) throw errors.rule({ en: 'This supplier is switched off', ar: 'هذا المورد موقوف' }, { field: 'supplierId' });
  return s;
}

// Payments, old debts, and confirmations of one supplier wait for each other
async function lockSupplier(trx: Trx, id: string) {
  const s = await trx.selectFrom('suppliers').select(['id', 'name']).where('id', '=', id).forUpdate().executeTakeFirst();
  if (!s) throw errors.notFound();
  return s;
}

// ---------- Receipts (C-04, C-43, STK-01, STK-02) ----------

export async function loadReceipt(trx: Trx, wholesalerId: string, id: string) {
  const r = await trx
    .selectFrom('receipts as r')
    .innerJoin('suppliers as s', 's.id', 'r.supplier_id')
    .leftJoin('employees as e', 'e.user_id', 'r.created_by')
    .selectAll('r')
    .select(['s.name as supplier_name', 'e.name as created_by_name'])
    .where('r.id', '=', id)
    .executeTakeFirst();
  if (!r) throw errors.notFound();
  const lines = await trx
    .selectFrom('receipt_lines as l')
    .innerJoin('products as p', 'p.id', 'l.product_id')
    .leftJoin('medicine_details as m', 'm.product_id', 'p.id')
    .select(['l.id', 'l.product_id', 'l.batch_number', 'l.expiry_date', 'l.batch_id', 'l.quantity', 'l.cost_price', 'l.public_price', 'l.discount_percent', 'p.name_ar', 'p.name_en', 'p.track_batches', 'p.product_type', 'm.public_price as product_public_price'])
    .where('l.receipt_id', '=', id)
    .orderBy('l.line_order')
    .execute();
  const money = (await supplierInvoices(trx, wholesalerId, [r.supplier_id])).get(id);
  return {
    id: r.id,
    receiptNumber: r.receipt_number,
    status: r.status,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    supplierInvoiceNumber: r.supplier_invoice_number,
    supplierInvoiceDate: r.supplier_invoice_date,
    totalAmount: r.total_amount,
    dueDate: r.due_date,
    isOldDebt: r.is_old_debt,
    cancelReason: r.cancel_reason,
    ...moneyFields(money),
    linkedPaid: money?.linkedPaid ?? null,
    payments: await supplierPayments(trx, { receiptId: id }),
    createdBy: r.created_by_name,
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at,
    lines: lines.map((l) => ({
      id: l.id,
      productId: l.product_id,
      product: { nameAr: l.name_ar, nameEn: l.name_en, productType: l.product_type, publicPrice: l.product_public_price },
      trackBatches: l.track_batches,
      batchNumber: l.batch_number,
      expiryDate: l.expiry_date,
      quantity: l.quantity,
      costPrice: l.cost_price,
      publicPrice: l.public_price,
      discountPercent: l.discount_percent,
      lineTotal: fromPiasters(toPiasters(l.cost_price) * l.quantity),
    })),
  };
}

export async function createReceipt(trx: Trx, actor: Actor, supplierId: string) {
  await activeSupplier(trx, supplierId);
  const r = await trx
    .insertInto('receipts')
    .values({ wholesaler_id: actor.wholesalerId, supplier_id: supplierId, created_by: actor.userId })
    .returning('id')
    .executeTakeFirstOrThrow();
  return r.id;
}

// A confirmed receipt cannot be edited (C-09)
const alreadyConfirmed = () =>
  new AppError(409, 'STATUS_CHANGED', {
    en: 'This receipt is already confirmed and cannot be changed',
    ar: 'هذا الاستلام مؤكد ولا يمكن تعديله',
  });

async function draft(trx: Trx, id: string) {
  const r = await trx.selectFrom('receipts').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!r) throw errors.notFound();
  if (r.status !== 'draft') throw alreadyConfirmed();
  return r;
}

// The supplier of a draft, without locking it: reading an invoice changes nothing
export async function draftSupplier(trx: Trx, id: string): Promise<string> {
  const r = await trx.selectFrom('receipts').select(['status', 'supplier_id']).where('id', '=', id).executeTakeFirst();
  if (!r) throw errors.notFound();
  if (r.status !== 'draft') throw alreadyConfirmed();
  return (await activeSupplier(trx, r.supplier_id)).id;
}

export async function updateReceipt(
  trx: Trx,
  actor: Actor,
  id: string,
  input: {
    supplierId?: string;
    supplierInvoiceNumber?: string | null;
    supplierInvoiceDate?: string | null;
    dueDate?: string | null;
    lines?: Array<{ productId: string; batchNumber: string | null; expiryDate: string | null; quantity: number; costPrice: string; publicPrice: string | null; discountPercent: string | null }>;
  },
) {
  const before = await draft(trx, id);
  const invoiceDate = input.supplierInvoiceDate !== undefined ? input.supplierInvoiceDate : before.supplier_invoice_date;
  const dueDate = input.dueDate !== undefined ? input.dueDate : before.due_date;
  if (invoiceDate && dueDate && dueDate < invoiceDate) {
    throw errors.rule({ en: 'The last day to pay is before the date of the invoice', ar: 'آخر موعد للدفع قبل تاريخ الفاتورة' }, { field: 'dueDate' });
  }
  if (input.supplierId) await activeSupplier(trx, input.supplierId);
  let total: string | undefined;
  if (input.lines) {
    const ids = [...new Set(input.lines.map((l) => l.productId))];
    const found = ids.length ? await trx.selectFrom('products').select(['id', 'product_type']).where('id', 'in', ids).execute() : [];
    if (found.length !== ids.length) throw errors.rule({ en: 'A product in the list does not exist', ar: 'منتج في القائمة غير موجود' });
    // Only a medicine has a public price and a discount (C-120)
    const cosmetics = new Set(found.filter((p) => p.product_type === 'cosmetic').map((p) => p.id));
    const wrong = input.lines.findIndex((l) => l.discountPercent !== null && cosmetics.has(l.productId));
    if (wrong >= 0) throw errors.rule({ en: 'A discount from the public price is only for medicines. Write the unit cost', ar: 'الخصم من سعر الجمهور للأدوية فقط. اكتب تكلفة الوحدة' }, { field: `lines.${wrong}.discountPercent` });
    await trx.deleteFrom('receipt_lines').where('receipt_id', '=', id).execute();
    if (input.lines.length) {
      await trx
        .insertInto('receipt_lines')
        .values(
          input.lines.map((l, i) => ({
            wholesaler_id: actor.wholesalerId,
            receipt_id: id,
            product_id: l.productId,
            batch_number: l.batchNumber,
            expiry_date: l.expiryDate,
            quantity: l.quantity,
            cost_price: l.costPrice,
            public_price: l.publicPrice,
            discount_percent: l.discountPercent,
            line_order: i,
          })),
        )
        .execute();
    }
    total = fromPiasters(input.lines.reduce((s, l) => s + toPiasters(l.costPrice) * l.quantity, 0));
  }
  await trx
    .updateTable('receipts')
    .set({
      ...(input.supplierId && { supplier_id: input.supplierId }),
      ...(input.supplierInvoiceNumber !== undefined && { supplier_invoice_number: input.supplierInvoiceNumber }),
      ...(input.supplierInvoiceDate !== undefined && { supplier_invoice_date: input.supplierInvoiceDate }),
      ...(input.dueDate !== undefined && { due_date: input.dueDate }),
      ...(total !== undefined && { total_amount: total }),
    })
    .where('id', '=', id)
    .execute();
}

// One name used for two products on the same invoice is not certain, so it is not remembered
function onlyClearNames(names: Array<{ text: string; productId: string }>) {
  const products = new Map<string, Set<string>>();
  for (const n of names) {
    const key = comparableName(n.text);
    products.set(key, (products.get(key) ?? new Set()).add(n.productId));
  }
  return names.filter((n) => products.get(comparableName(n.text))!.size === 1);
}

// The same invoice of the same supplier is refused the second time (C-118). An empty number says nothing.
async function refuseSameNumber(trx: Trx, supplierId: string, number: string | null) {
  const wanted = comparableInvoiceNumber(number ?? '');
  if (!wanted) return;
  const rows = await trx.selectFrom('receipts').select('supplier_invoice_number').where('supplier_id', '=', supplierId).where('status', '=', 'confirmed').where('supplier_invoice_number', 'is not', null).execute();
  if (rows.some((x) => comparableInvoiceNumber(x.supplier_invoice_number!) === wanted)) {
    throw errors.rule(
      { en: 'This supplier invoice number is already saved for this supplier', ar: 'رقم فاتورة المورد هذا مسجل من قبل لنفس المورد' },
      { field: 'supplierInvoiceNumber' },
    );
  }
}

type NewSupplierPayment = {
  supplierId: string;
  receiptId: string | null;
  amount: string;
  method: (typeof PAYMENT_METHODS)[number];
  paidOn: string;
  reference: string | null;
};

async function insertPayment(trx: Trx, actor: Actor, p: NewSupplierPayment, invoiceNumber: string | null, idempotencyKey: string | null = null) {
  const created = await trx
    .insertInto('supplier_payments')
    .values({
      wholesaler_id: actor.wholesalerId,
      supplier_id: p.supplierId,
      receipt_id: p.receiptId,
      amount: p.amount,
      method: p.method,
      paid_on: p.paidOn,
      reference: p.reference,
      recorded_by: actor.userId,
      idempotency_key: idempotencyKey,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await logActivity(trx, actor, {
    action: 'supplier_payment_recorded',
    entityType: 'supplier',
    entityId: p.supplierId,
    details: { amount: p.amount, method: p.method, ...(p.receiptId && { receiptId: p.receiptId, number: invoiceNumber }) },
  });
  return created.id;
}

// Confirms the receipt: stock goes up, cost prices update (C-75), and the supplier balance goes up. All together.
// names are the supplier's own names for products, from an invoice that was read (C-97).
// paid is what was handed over with the goods (A-40).
export async function confirmReceipt(
  trx: Trx,
  actor: Actor,
  id: string,
  names: Array<{ text: string; productId: string }> = [],
  paid?: { amount: string; method: NewSupplierPayment['method']; reference: string | null },
) {
  const r = await draft(trx, id);
  await lockSupplier(trx, r.supplier_id);
  await activeSupplier(trx, r.supplier_id);
  await refuseSameNumber(trx, r.supplier_id, r.supplier_invoice_number);
  if (paid && toPiasters(paid.amount) > toPiasters(r.total_amount)) {
    throw errors.rule({ en: `The amount paid is more than the total ${r.total_amount}`, ar: `المبلغ المدفوع أكبر من الإجمالي ${r.total_amount}` }, { field: 'paid.amount' });
  }
  const lines = await trx
    .selectFrom('receipt_lines as l')
    .innerJoin('products as p', 'p.id', 'l.product_id')
    .select(['l.id', 'l.product_id', 'l.batch_number', 'l.expiry_date', 'l.quantity', 'l.cost_price', 'p.track_batches', 'p.cost_price as product_cost', 'p.name_en'])
    .where('l.receipt_id', '=', id)
    .orderBy('l.line_order')
    .execute();
  if (lines.length === 0) throw errors.rule({ en: 'Add at least one product', ar: 'أضف منتجاً واحداً على الأقل' });

  const problems: Record<string, string> = {};
  lines.forEach((l, i) => {
    if (l.track_batches && (!l.batch_number || !l.expiry_date)) problems[`lines.${i}.batchNumber`] = 'batch_required';
  });
  if (Object.keys(problems).length) {
    throw errors.rule({ en: 'Batch number and expiry date are required for these products', ar: 'رقم التشغيلة وتاريخ الصلاحية مطلوبان لهذه المنتجات' }, { fields: problems });
  }

  const received = new Set(lines.map((l) => l.product_id));
  if (names.some((n) => !received.has(n.productId))) {
    throw errors.rule({ en: 'A remembered name is for a product that is not in this receipt', ar: 'أحد الأسماء لمنتج غير موجود في هذا الاستلام' }, { field: 'names' });
  }
  if (actor.userId) await rememberNames(trx, { wholesalerId: actor.wholesalerId, userId: actor.userId }, { type: 'supplier', id: r.supplier_id }, onlyClearNames(names));

  const number = await nextNumber(trx, actor.wholesalerId, 'receipt', 'REC');
  const newCost = new Map<string, { old: string | null; next: string }>();
  for (const l of lines) {
    let batchId: string;
    if (l.track_batches) {
      batchId = (await batchByNumber(trx, actor.wholesalerId, l.product_id, l.batch_number!.trim(), l.expiry_date!)).id;
    } else {
      batchId = (await trx.selectFrom('batches').select('id').where('product_id', '=', l.product_id).where('batch_number', 'is', null).executeTakeFirstOrThrow()).id;
    }
    await trx.updateTable('receipt_lines').set({ batch_id: batchId }).where('id', '=', l.id).execute();
    await receiveIntoBatch(trx, actor, { productId: l.product_id, batchId, quantity: l.quantity, documentId: id });
    if (!sameMoney(l.cost_price, l.product_cost)) newCost.set(l.product_id, { old: l.product_cost, next: l.cost_price });
  }
  for (const [productId, c] of newCost) {
    await trx.updateTable('products').set({ cost_price: c.next, updated_at: new Date() }).where('id', '=', productId).execute();
    await trx
      .insertInto('price_history')
      .values({ wholesaler_id: actor.wholesalerId, product_id: productId, price_type: 'cost', old_price: c.old, new_price: c.next, changed_by: actor.userId })
      .execute();
  }
  await trx
    .updateTable('receipts')
    .set({ status: 'confirmed', receipt_number: number, confirmed_by: actor.userId, confirmed_at: new Date() })
    .where('id', '=', id)
    .execute();
  await logActivity(trx, actor, {
    action: 'receipt_confirmed',
    entityType: 'receipt',
    entityId: id,
    details: { number, supplierId: r.supplier_id, lines: lines.length, invoiceNumber: r.supplier_invoice_number, total: r.total_amount, paid: paid?.amount ?? '0.00' },
  });
  if (paid) {
    const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', actor.wholesalerId).executeTakeFirstOrThrow();
    await insertPayment(trx, actor, { ...paid, supplierId: r.supplier_id, receiptId: id, paidOn: todayIn(w.time_zone) }, number);
  }
}

// ---------- Supplier payments (ACC-09) ----------

export async function recordSupplierPayment(trx: Trx, actor: Actor, input: NewSupplierPayment, idempotencyKey: string | null) {
  // Locked first, so two payments at the same moment cannot pass what is left
  await lockSupplier(trx, input.supplierId);
  // The same tap again, after a lost answer
  if (idempotencyKey) {
    const existing = await trx.selectFrom('supplier_payments').select(['id', 'supplier_id']).where('idempotency_key', '=', idempotencyKey).executeTakeFirst();
    if (existing) {
      if (existing.supplier_id !== input.supplierId) throw new AppError(409, 'STATUS_CHANGED', { en: 'Open the page again and try once more', ar: 'افتح الصفحة مرة أخرى وحاول' });
      return existing.id;
    }
  }
  let number: string | null = null;
  if (input.receiptId) {
    const r = await trx.selectFrom('receipts').select(['supplier_id', 'status', 'receipt_number']).where('id', '=', input.receiptId).executeTakeFirst();
    if (!r) throw errors.notFound();
    if (r.supplier_id !== input.supplierId || r.status !== 'confirmed') {
      throw errors.rule({ en: 'This invoice cannot be paid for this supplier', ar: 'لا يمكن الدفع على هذه الفاتورة لهذا المورد' }, { field: 'receiptId' });
    }
    number = r.receipt_number;
    const left = (await supplierInvoices(trx, actor.wholesalerId, [input.supplierId])).get(input.receiptId)!.left;
    if (toPiasters(input.amount) > toPiasters(left)) {
      throw errors.rule({ en: `The amount is more than the ${left} left`, ar: `المبلغ أكبر من المتبقي ${left}` }, { left });
    }
  }
  return insertPayment(trx, actor, input, number, idempotencyKey);
}

// ---------- Old debts to suppliers (C-119) ----------

export async function supplierOldDebtOf(trx: Trx, supplierId: string) {
  return trx.selectFrom('receipts').selectAll().where('supplier_id', '=', supplierId).where('is_old_debt', '=', true).where('status', '=', 'confirmed').executeTakeFirst();
}

// A confirmed invoice without products. It never touches stock or cost prices.
export async function addSupplierOldDebt(trx: Trx, actor: Actor, supplierId: string, input: { amount: string; dueDate: string | null }) {
  // Locked, so two taps at the same moment wait for each other
  const s = await lockSupplier(trx, supplierId);
  const existing = await supplierOldDebtOf(trx, supplierId);
  if (existing) {
    // The same tap again, after a lost answer
    if (toPiasters(existing.total_amount) === toPiasters(input.amount) && existing.due_date === input.dueDate) return;
    throw new AppError(409, 'STATUS_CHANGED', { en: 'This supplier already has an old debt. Cancel it first', ar: 'هذا المورد له دين قديم مسجل. ألغه أولاً' });
  }
  const number = await nextNumber(trx, actor.wholesalerId, 'supplier_old_debt', 'OLDS');
  const r = await trx
    .insertInto('receipts')
    .values({
      wholesaler_id: actor.wholesalerId,
      supplier_id: supplierId,
      receipt_number: number,
      total_amount: input.amount,
      due_date: input.dueDate,
      is_old_debt: true,
      status: 'confirmed',
      created_by: actor.userId,
      confirmed_by: actor.userId,
      confirmed_at: new Date(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await logActivity(trx, actor, { action: 'supplier_old_debt_added', entityType: 'supplier', entityId: supplierId, details: { amount: input.amount, number, receiptId: r.id, supplier: s.name } });
}

// A mistake is cancelled with a reason and written again, never changed (C-10)
export async function cancelSupplierOldDebt(trx: Trx, actor: Actor, supplierId: string, reason: string) {
  const s = await lockSupplier(trx, supplierId);
  const d = await supplierOldDebtOf(trx, supplierId);
  if (!d) throw new AppError(409, 'STATUS_CHANGED', { en: 'This supplier has no old debt', ar: 'لا يوجد دين قديم لهذا المورد' });
  const payment = await trx.selectFrom('supplier_payments').select('id').where('receipt_id', '=', d.id).where('cancelled_at', 'is', null).executeTakeFirst();
  if (payment) throw errors.rule({ en: 'A payment was made for this debt. Cancel its payments first', ar: 'تم دفع جزء من هذا الدين. ألغ مدفوعاته أولاً' });
  await trx.updateTable('receipts').set({ status: 'cancelled', cancelled_at: new Date(), cancelled_by: actor.userId, cancel_reason: reason }).where('id', '=', d.id).execute();
  await logActivity(trx, actor, {
    action: 'supplier_old_debt_cancelled',
    entityType: 'supplier',
    entityId: supplierId,
    reason,
    details: { amount: d.total_amount, number: d.receipt_number, receiptId: d.id, supplier: s.name },
    important: true,
  });
}

// ---------- Supplier returns (C-42, C-65, STK-19) ----------

export async function loadSupplierReturn(trx: Trx, id: string) {
  const r = await trx
    .selectFrom('supplier_returns as r')
    .innerJoin('suppliers as s', 's.id', 'r.supplier_id')
    .leftJoin('employees as e', 'e.user_id', 'r.created_by')
    .leftJoin('employees as d', 'd.user_id', 'r.decided_by')
    .selectAll('r')
    .select(['s.name as supplier_name', 'e.name as created_by_name', 'd.name as decided_by_name'])
    .where('r.id', '=', id)
    .executeTakeFirst();
  if (!r) throw errors.notFound();
  const lines = await trx
    .selectFrom('supplier_return_lines as l')
    .innerJoin('products as p', 'p.id', 'l.product_id')
    .innerJoin('batches as b', 'b.id', 'l.batch_id')
    .select(['l.id', 'l.product_id', 'l.batch_id', 'l.stock_state', 'l.quantity', 'l.cost_price', 'p.name_ar', 'p.name_en', 'b.batch_number', 'b.expiry_date'])
    .where('l.supplier_return_id', '=', id)
    .execute();
  return {
    id: r.id,
    returnNumber: r.return_number,
    status: r.status,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    reason: r.reason,
    note: r.note,
    totalValue: r.total_value,
    createdBy: r.created_by_name,
    createdAt: r.created_at,
    decidedBy: r.decided_by_name,
    decidedAt: r.decided_at,
    rejectionReason: r.rejection_reason,
    lines: lines.map((l) => ({
      id: l.id,
      productId: l.product_id,
      product: { nameAr: l.name_ar, nameEn: l.name_en },
      batchId: l.batch_id,
      batchNumber: l.batch_number,
      expiryDate: l.expiry_date,
      stockState: l.stock_state,
      quantity: l.quantity,
      costPrice: l.cost_price,
    })),
  };
}

// The value of a returned unit is the cost on the latest receipt of that batch, or else the product's cost price
async function unitCost(trx: Trx, productId: string, batchId: string) {
  const fromReceipt = await trx
    .selectFrom('receipt_lines as l')
    .innerJoin('receipts as r', 'r.id', 'l.receipt_id')
    .select('l.cost_price')
    .where('l.batch_id', '=', batchId)
    .where('r.status', '=', 'confirmed')
    .orderBy('r.confirmed_at', 'desc')
    .executeTakeFirst();
  if (fromReceipt) return fromReceipt.cost_price;
  const p = await trx.selectFrom('products').select(['cost_price', 'name_ar', 'name_en']).where('id', '=', productId).executeTakeFirst();
  if (!p) throw errors.notFound();
  // Without a cost we cannot know what the supplier owes us. It is never counted as 0.
  if (p.cost_price === null) {
    throw errors.rule(
      { en: `${p.name_en} has no cost price yet. The owner writes it on the product page first`, ar: `${p.name_ar} بدون سعر تكلفة. يكتبه المالك في صفحة المنتج أولاً` },
      { productId },
    );
  }
  return p.cost_price;
}

export async function createSupplierReturn(
  trx: Trx,
  actor: Actor,
  input: {
    supplierId: string;
    reason: SupplierReturnReason;
    note: string | null;
    lines: Array<{ productId: string; batchId: string; stockState: 'sellable' | 'damaged' | 'expired'; quantity: number }>;
  },
) {
  const supplier = await activeSupplier(trx, input.supplierId);
  const number = await nextNumber(trx, actor.wholesalerId, 'supplier_return', 'SRT');

  const priced = [];
  for (const l of input.lines) {
    priced.push({ ...l, cost: await unitCost(trx, l.productId, l.batchId) });
  }
  const total = fromPiasters(priced.reduce((s, l) => s + toPiasters(l.cost) * l.quantity, 0));

  const r = await trx
    .insertInto('supplier_returns')
    .values({
      wholesaler_id: actor.wholesalerId,
      return_number: number,
      supplier_id: supplier.id,
      status: 'confirmed',
      reason: input.reason,
      note: input.note,
      total_value: total,
      created_by: actor.userId,
      confirmed_at: new Date(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .insertInto('supplier_return_lines')
    .values(
      priced.map((l) => ({
        wholesaler_id: actor.wholesalerId,
        supplier_return_id: r.id,
        product_id: l.productId,
        batch_id: l.batchId,
        stock_state: l.stockState,
        quantity: l.quantity,
        cost_price: l.cost,
      })),
    )
    .execute();

  for (const l of priced) {
    const m = { productId: l.productId, batchId: l.batchId, state: l.stockState, quantity: l.quantity, documentId: r.id };
    await removeForSupplierReturn(trx, actor, m);
  }

  const owners = await theOwner(trx, actor.userId);
  await logActivity(trx, actor, {
    action: 'supplier_return_confirmed',
    entityType: 'supplier_return',
    entityId: r.id,
    reason: input.note ?? input.reason,
    details: { number, supplier: supplier.name, total },
    important: true,
  });
  // C-65: nobody has to approve it, and the owner gets an alert
  await notify(trx, actor.wholesalerId, owners, {
    type: 'supplier_return_confirmed',
    title: { en: `Goods returned to ${supplier.name}`, ar: `تم إرجاع بضاعة إلى ${supplier.name}` },
    body: await signed(trx, actor.userId, { en: `${number} · ${total} EGP`, ar: `${number} · ${total} جنيه` }),
    entityType: 'supplier_return',
    entityId: r.id,
  });
  return r.id;
}
