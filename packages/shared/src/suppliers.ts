import { z } from 'zod';
import { moneySchema } from './catalog';
import { applyDiscount } from './money';
import { normalizePhone } from './phone';

const text = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date');
// A date that is in the calendar: 2026-02-30 is not
const realDate = date.refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'invalid_date');

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'instapay', 'vodafone_cash', 'other'] as const;
const paidAmount = moneySchema.refine((v) => Number(v) > 0, 'invalid_money');
// What is paid and left on a supplier invoice (C-117)
export const PAY_STATES = ['unpaid', 'partly_paid', 'paid'] as const;
export type PayState = (typeof PAY_STATES)[number];
export const PAY_FILTERS = [...PAY_STATES, 'late', 'open'] as const;

// One spelling for a supplier's invoice number: no difference between cases, spaces, or Arabic and Latin digits (C-118)
export const comparableInvoiceNumber = (v: string) =>
  v
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[\s\p{Cf}]+/gu, '')
    .toLowerCase();

export const supplierSchema = z.object({
  name: text(),
  contactPerson: optionalText(),
  // Suppliers may have landlines, so only a light check here
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .nullable()
    .transform((v) => (v ? (normalizePhone(v) ?? v) : null)),
  address: optionalText(500),
});
export const updateSupplierSchema = supplierSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'nothing_to_change');

// A supplier may give no discount at all, so 0 is a discount here (C-120)
const SUPPLIER_DISCOUNT = /^\d{1,2}(\.\d{1,2})?$/;
export const isSupplierDiscount = (v: string) => SUPPLIER_DISCOUNT.test(v.trim());

// C-43: the goods and the supplier's invoice in one receipt.
// The cost is written, or it is the public price minus the supplier's discount, and then it is always calculated here (C-120).
export const receiptLineSchema = z.object({
  productId: z.string().uuid(),
  batchNumber: optionalText(64),
  expiryDate: date.optional().nullable().transform((v) => v ?? null),
  quantity: z.number().int().min(1).max(10_000_000),
  costPrice: moneySchema.optional(),
  publicPrice: moneySchema.optional().nullable().transform((v) => v ?? null),
  discountPercent: z.string().trim().regex(SUPPLIER_DISCOUNT, 'invalid_percent').optional().nullable().transform((v) => v ?? null),
}).transform((l, ctx) => {
  const refuse = (field: string, message: string) => {
    ctx.addIssue({ code: 'custom', path: [field], message });
    return z.NEVER;
  };
  if (l.publicPrice === null && l.discountPercent === null) return l.costPrice === undefined ? refuse('costPrice', 'required') : { ...l, costPrice: l.costPrice };
  if (l.publicPrice === null) return refuse('publicPrice', 'required');
  if (l.discountPercent === null) return refuse('discountPercent', 'required');
  return { ...l, costPrice: applyDiscount(l.publicPrice, l.discountPercent) };
});
export const createReceiptSchema = z.object({ supplierId: z.string().uuid() });
// A field that is left out stays as it is. null empties it.
export const updateReceiptSchema = z.object({
  supplierId: z.string().uuid().optional(),
  supplierInvoiceNumber: optionalText(100).optional(),
  supplierInvoiceDate: date.nullable().optional(),
  dueDate: realDate.nullable().optional(),
  lines: z.array(receiptLineSchema).max(500).optional(),
}).refine((v) => Object.values(v).some((x) => x !== undefined), 'nothing_to_change');
// C-97: the supplier's own names for products of this receipt, remembered for the next invoice
export const confirmReceiptSchema = z.object({
  names: z.array(z.object({ text: text(300), productId: z.string().uuid() })).max(500).default([]),
  // Money handed over while saving the invoice (A-40)
  paid: z.object({ amount: paidAmount, method: z.enum(PAYMENT_METHODS), reference: optionalText(100) }).optional(),
});

export const SUPPLIER_RETURN_REASONS = ['expired', 'near_expiry', 'damaged', 'wrong_product', 'other'] as const;
// C-42, C-65
export const supplierReturnSchema = z
  .object({
    supplierId: z.string().uuid(),
    reason: z.enum(SUPPLIER_RETURN_REASONS),
    note: optionalText(500),
    lines: z
      .array(
        z.object({
          productId: z.string().uuid(),
          batchId: z.string().uuid(),
          stockState: z.enum(['sellable', 'damaged', 'expired']),
          quantity: z.number().int().min(1).max(10_000_000),
        }),
      )
      .min(1)
      .max(200),
  })
  .refine((v) => v.reason !== 'other' || !!v.note, { message: 'note_required', path: ['note'] });

export const reasonSchema = z.object({ reason: z.string().trim().min(1, 'reason_required').max(500) });

export const supplierPaymentSchema = z.object({
  supplierId: z.string().uuid(),
  amount: paidAmount,
  method: z.enum(PAYMENT_METHODS),
  paidOn: date,
  reference: optionalText(100),
  receiptId: z.string().uuid().optional().nullable().transform((v) => v ?? null),
});

// What was owed to the supplier before Cosmo (C-119)
export const supplierOldDebtSchema = z.object({
  amount: paidAmount,
  dueDate: realDate.optional().nullable().transform((v) => v || null),
});
