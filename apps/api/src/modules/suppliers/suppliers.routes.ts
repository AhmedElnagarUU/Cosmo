import { Router } from 'express';
import { sql } from 'kysely';
import {
  confirmReceiptSchema,
  createReceiptSchema,
  reasonSchema,
  supplierOldDebtSchema,
  supplierPaymentSchema,
  PAY_FILTERS,
  supplierReturnSchema,
  supplierSchema,
  updateReceiptSchema,
  updateSupplierSchema,
} from '@cosmo/shared';
import { validate } from '../../core/validation';
import { allow } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { logActivity } from '../../core/activity';
import { aiFileBody, aiFileSchema, aiRateLimit, checkAiFile } from '../../core/ai-file';
import { errors } from '../../core/errors';
import { idempotencyKeyOf, pageOf, param } from '../../core/http';
import { moneyFields, supplierInvoices, supplierPayments } from './supplier-invoices.service';
import {
  confirmReceipt,
  createReceipt,
  createSupplierReturn,
  addSupplierOldDebt,
  cancelSupplierOldDebt,
  recordSupplierPayment,
  supplierOldDebtOf,
  loadReceipt,
  loadSupplierReturn,
  supplierBalances,
  updateReceipt,
} from './suppliers.service';
import { readInvoice } from './invoice-reading.service';

export function supplierRoutes(): Router {
  const r = Router();
  const readers = allow('suppliers.view');
  const writers = allow('suppliers.manage');
  const money = allow('money.manage');

  // ---------- Suppliers (C-03) ----------
  r.get('/suppliers', allow('suppliers.list'), async (req, res) => {
    const ctx = auth(req);
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      let q = trx.selectFrom('suppliers').selectAll();
      if (req.query.status !== 'all') q = q.where('is_active', '=', true);
      const rows = await q.orderBy(sql`lower(name)`).execute();
      const balances = await supplierBalances(trx, rows.map((x) => x.id));
      return rows.map((s) => ({
        id: s.id,
        name: s.name,
        contactPerson: s.contact_person,
        phone: s.phone,
        address: s.address,
        isActive: s.is_active,
        ...balances.get(s.id),
      }));
    });
    res.json({ items: result });
  });

  r.post('/suppliers', writers, async (req, res) => {
    const ctx = auth(req);
    const input = validate(supplierSchema, req.body);
    const row = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const exists = await trx.selectFrom('suppliers').select('id').where(sql`lower(name)`, '=', input.name.toLowerCase()).executeTakeFirst();
      if (exists) throw errors.rule({ en: 'A supplier with this name exists', ar: 'يوجد مورد بنفس الاسم' }, { field: 'name' });
      const created = await trx
        .insertInto('suppliers')
        .values({ wholesaler_id: ctx.wholesalerId, name: input.name, contact_person: input.contactPerson, phone: input.phone, address: input.address })
        .returning('id')
        .executeTakeFirstOrThrow();
      await logActivity(trx, actorOf(ctx), { action: 'supplier_created', entityType: 'supplier', entityId: created.id, details: { name: input.name } });
      return created;
    });
    res.status(201).json({ id: row.id });
  });

  r.get('/suppliers/:id', readers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const s = await trx.selectFrom('suppliers').selectAll().where('id', '=', id).executeTakeFirst();
      if (!s) throw errors.notFound();
      const balance = (await supplierBalances(trx, [id])).get(id);
      const receipts = await trx
        .selectFrom('receipts')
        .select(['id', 'receipt_number', 'status', 'supplier_invoice_number', 'total_amount', 'due_date', 'is_old_debt', 'created_at', 'confirmed_at'])
        .where('supplier_id', '=', id)
        // A cancelled old debt is only history
        .where('status', '<>', 'cancelled')
        .orderBy('created_at', 'desc')
        .limit(50)
        .execute();
      const returns = await trx
        .selectFrom('supplier_returns')
        .select(['id', 'return_number', 'status', 'reason', 'total_value', 'created_at'])
        .where('supplier_id', '=', id)
        .orderBy('created_at', 'desc')
        .limit(50)
        .execute();
      const payments = await supplierPayments(trx, { supplierId: id }, 50);
      const money = await supplierInvoices(trx, ctx.wholesalerId, [id]);
      const debt = await supplierOldDebtOf(trx, id);
      return {
        id: s.id,
        name: s.name,
        contactPerson: s.contact_person,
        phone: s.phone,
        address: s.address,
        isActive: s.is_active,
        ...balance,
        receipts: receipts.map((x) => ({
          id: x.id,
          number: x.receipt_number,
          status: x.status,
          supplierInvoiceNumber: x.supplier_invoice_number,
          total: x.total_amount,
          dueDate: x.due_date,
          isOldDebt: x.is_old_debt,
          at: x.confirmed_at ?? x.created_at,
          ...moneyFields(money.get(x.id)),
        })),
        oldDebt: debt
          ? { receiptId: debt.id, amount: debt.total_amount, dueDate: debt.due_date, linkedPaid: money.get(debt.id)!.linkedPaid, ...moneyFields(money.get(debt.id)) }
          : null,
        supplierReturns: returns.map((x) => ({ id: x.id, number: x.return_number, status: x.status, reason: x.reason, total: x.total_value, at: x.created_at })),
        payments,
      };
    });
    res.json(out);
  });

  r.patch('/suppliers/:id', writers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(updateSupplierSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const row = await trx
        .updateTable('suppliers')
        .set({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.contactPerson !== undefined && { contact_person: input.contactPerson }),
          ...(input.phone !== undefined && { phone: input.phone }),
          ...(input.address !== undefined && { address: input.address }),
          ...(input.isActive !== undefined && { is_active: input.isActive }),
        })
        .where('id', '=', id)
        .returning('id')
        .executeTakeFirst();
      if (!row) throw errors.notFound();
      await logActivity(trx, actorOf(ctx), { action: 'supplier_changed', entityType: 'supplier', entityId: id, details: input });
    });
    res.json({ ok: true });
  });

  // ---------- Receipts ----------
  // Paid and left are calculated (C-117), so the pay filter and the pages are applied after the calculation
  r.get('/receipts', readers, async (req, res) => {
    const ctx = auth(req);
    const { page, limit, offset } = pageOf(req);
    const pay = PAY_FILTERS.find((x) => x === req.query.pay);
    const supplierId = typeof req.query.supplierId === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.supplierId) ? req.query.supplierId : null;
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      let q = trx
        .selectFrom('receipts as r')
        .innerJoin('suppliers as s', 's.id', 'r.supplier_id')
        .select(['r.id', 'r.receipt_number', 'r.status', 'r.supplier_id', 'r.supplier_invoice_number', 'r.total_amount', 'r.due_date', 'r.is_old_debt', 'r.created_at', 'r.confirmed_at', 's.name'])
        .where('r.status', '<>', 'cancelled');
      if (req.query.status === 'draft' || req.query.status === 'confirmed') q = q.where('r.status', '=', req.query.status);
      if (supplierId) q = q.where('r.supplier_id', '=', supplierId);
      const rows = await q.orderBy('r.created_at', 'desc').orderBy('r.id').execute();
      const money = await supplierInvoices(trx, ctx.wholesalerId, supplierId ? [supplierId] : undefined);
      const wanted = rows.filter((x) => {
        if (!pay) return true;
        const m = money.get(x.id);
        if (!m) return false;
        return pay === 'late' ? m.late : pay === 'open' ? m.payState !== 'paid' : m.payState === pay;
      });
      return { money, rows: wanted.slice(offset, offset + limit), more: wanted.length > offset + limit };
    });
    res.json({
      items: out.rows.map((x) => ({
        id: x.id,
        number: x.receipt_number,
        status: x.status,
        supplierId: x.supplier_id,
        supplierName: x.name,
        supplierInvoiceNumber: x.supplier_invoice_number,
        total: x.total_amount,
        dueDate: x.due_date,
        isOldDebt: x.is_old_debt,
        at: x.confirmed_at ?? x.created_at,
        ...moneyFields(out.money.get(x.id)),
      })),
      page,
      limit,
      more: out.more,
    });
  });

  r.post('/receipts', writers, async (req, res) => {
    const ctx = auth(req);
    const input = validate(createReceiptSchema, req.body);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => loadReceipt(trx, ctx.wholesalerId, await createReceipt(trx, actorOf(ctx), input.supplierId)));
    res.status(201).json(out);
  });

  r.get('/receipts/:id', readers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => loadReceipt(trx, ctx.wholesalerId, id)));
  });

  r.patch('/receipts/:id', writers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(updateReceiptSchema, req.body);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await updateReceipt(trx, actorOf(ctx), id, input);
      return loadReceipt(trx, ctx.wholesalerId, id);
    });
    res.json(out);
  });

  // STK-20: fills the form from the supplier's invoice. Nothing is saved, and the file is not kept (C-94, C-96)
  r.post('/receipts/:id/read-invoice', writers, aiRateLimit(), aiFileBody, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const file = checkAiFile(validate(aiFileSchema, req.body), true);
    res.json(await readInvoice(res.locals.db, res.locals.ai, actorOf(ctx), id, file));
  });

  r.post('/receipts/:id/confirm', writers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(confirmReceiptSchema, req.body);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      await confirmReceipt(trx, actorOf(ctx), id, input.names, input.paid);
      return loadReceipt(trx, ctx.wholesalerId, id);
    });
    res.json(out);
  });

  // ---------- Supplier returns ----------
  r.get('/supplier-returns', readers, async (req, res) => {
    const ctx = auth(req);
    const rows = await withTenant(res.locals.db, ctx.wholesalerId, (trx) => {
      let q = trx
        .selectFrom('supplier_returns as x')
        .innerJoin('suppliers as s', 's.id', 'x.supplier_id')
        .select(['x.id', 'x.return_number', 'x.status', 'x.reason', 'x.total_value', 'x.created_at', 's.name']);
      const st = req.query.status;
      if (st === 'waiting_for_owner' || st === 'confirmed' || st === 'rejected') q = q.where('x.status', '=', st);
      return q.orderBy('x.created_at', 'desc').limit(100).execute();
    });
    res.json({ items: rows.map((x) => ({ id: x.id, number: x.return_number, status: x.status, reason: x.reason, total: x.total_value, supplierName: x.name, at: x.created_at })) });
  });

  r.post('/supplier-returns', writers, async (req, res) => {
    const ctx = auth(req);
    const input = validate(supplierReturnSchema, req.body);
    const out = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => loadSupplierReturn(trx, await createSupplierReturn(trx, actorOf(ctx), input)));
    res.status(201).json(out);
  });

  r.get('/supplier-returns/:id', readers, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    res.json(await withTenant(res.locals.db, ctx.wholesalerId, (trx) => loadSupplierReturn(trx, id)));
  });

  // ---------- Supplier payments (ACC-09) ----------
  r.post('/supplier-payments', money, async (req, res) => {
    const ctx = auth(req);
    const input = validate(supplierPaymentSchema, req.body);
    const id = await withTenant(res.locals.db, ctx.wholesalerId, (trx) => recordSupplierPayment(trx, actorOf(ctx), input, idempotencyKeyOf(req)));
    res.status(201).json({ id });
  });

  // ---------- Old debts to suppliers (C-119, ACC-15) ----------
  r.post('/suppliers/:id/old-debt', money, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(supplierOldDebtSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, (trx) => addSupplierOldDebt(trx, actorOf(ctx), id, input));
    res.json({ ok: true });
  });

  r.post('/suppliers/:id/old-debt/cancel', money, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(reasonSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, (trx) => cancelSupplierOldDebt(trx, actorOf(ctx), id, input.reason));
    res.json({ ok: true });
  });

  // A saved payment is never edited. A wrong one is cancelled with a reason (C-10)
  r.post('/supplier-payments/:id/cancel', money, async (req, res) => {
    const ctx = auth(req);
    const id = param(req, 'id');
    const input = validate(reasonSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const row = await trx
        .updateTable('supplier_payments')
        .set({ cancelled_at: new Date(), cancelled_by: ctx.userId, cancel_reason: input.reason })
        .where('id', '=', id)
        .where('cancelled_at', 'is', null)
        .returning(['supplier_id', 'amount'])
        .executeTakeFirst();
      if (!row) throw errors.notFound();
      await logActivity(trx, actorOf(ctx), {
        action: 'supplier_payment_cancelled',
        entityType: 'supplier',
        entityId: row.supplier_id,
        reason: input.reason,
        details: { paymentId: id, amount: row.amount },
        important: true,
      });
    });
    res.json({ ok: true });
  });

  return r;
}
