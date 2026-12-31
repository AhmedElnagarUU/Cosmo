import { z } from 'zod';
import { applyDiscount } from './money';

// Product fields (C-66, docs/workflows/10-product-fields.md)

export const PRODUCT_TYPES = ['medicine', 'cosmetic'] as const;
export const APPLIES_TO = ['medicine', 'cosmetic', 'both'] as const;
export const STORAGE = ['room', 'fridge'] as const;

// Money as text with up to two decimals, for example "125.50"
export const moneySchema = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, 'invalid_money');

const text = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

// Not filled means "not known" (C-66). It is kept as null, never as 0 or a guess.
const optionalId = z.string().uuid().optional().nullable().transform((v) => v ?? null);
const optionalMoney = moneySchema.optional().nullable().transform((v) => v ?? null);

// More than 0 and less than 100
const percent = z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, 'invalid_percent').refine((v) => Number(v) > 0, 'invalid_percent');

export const listItemSchema = z.object({
  nameAr: text(100),
  nameEn: text(100),
  appliesTo: z.enum(APPLIES_TO).optional(),
});
export const updateListItemSchema = z
  .object({
    nameAr: text(100).optional(),
    nameEn: text(100).optional(),
    appliesTo: z.enum(APPLIES_TO).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing_to_change');

export const medicineDetailsSchema = z.object({
  activeIngredient: optionalText(300),
  strength: optionalText(100),
  dosageFormId: optionalId,
  storage: z.enum(STORAGE).optional().nullable().transform((v) => v ?? null),
  publicPrice: optionalMoney,
  registrationNumber: optionalText(100),
  needsPrescription: z.boolean().optional().nullable().transform((v) => v ?? null),
});

export const cosmeticDetailsSchema = z.object({
  shadeName: optionalText(100),
  shadeNumber: optionalText(50),
  suitableFor: optionalText(200),
  periodAfterOpeningMonths: z.number().int().min(1).max(120).optional().nullable().transform((v) => v ?? null),
});

const productBase = {
  nameAr: text(),
  nameEn: text(),
  barcode: z
    .string()
    .trim()
    .max(64)
    .regex(/^[0-9A-Za-z-]*$/, 'invalid_barcode')
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  brandId: optionalId,
  categoryId: optionalId,
  unit: optionalText(50),
  packSize: optionalText(100),
  description: optionalText(2000),
};

// Only the two names and the selling price are required (C-66)
const newProduct = {
  ...productBase,
  suggestionId: z.string().uuid().optional().nullable(),
  costPrice: optionalMoney,
  sellingPrice: optionalMoney,
  trackBatches: z.boolean().optional().default(true),
};

// A medicine can have a discount from its public price in place of a selling price (C-113)
export const createProductSchema = z
  .discriminatedUnion('productType', [
    z.object({
      productType: z.literal('medicine'),
      ...newProduct,
      medicine: medicineDetailsSchema.extend({ discountPercent: percent.optional().nullable().transform((v) => v ?? null) }).optional().default({}),
    }),
    z.object({ productType: z.literal('cosmetic'), ...newProduct, cosmetic: cosmeticDetailsSchema.optional().default({}) }),
  ])
  .transform((v, ctx) => {
    const { discountPercent, publicPrice } = v.productType === 'medicine' ? v.medicine : { discountPercent: null, publicPrice: null };
    const refuse = (path: string[], message: string) => {
      ctx.addIssue({ code: 'custom', path, message });
      return z.NEVER;
    };
    if (!discountPercent) return v.sellingPrice === null ? refuse(['sellingPrice'], 'required') : { ...v, sellingPrice: v.sellingPrice };
    if (v.sellingPrice !== null) return refuse(['sellingPrice'], 'price_or_discount');
    if (publicPrice === null) return refuse(['medicine', 'publicPrice'], 'required');
    return { ...v, sellingPrice: applyDiscount(publicPrice, discountPercent) };
  });

// Editing never changes prices (C-64). The product type cannot change.
export const updateProductSchema = z.object({
  ...productBase,
  trackBatches: z.boolean().optional(),
  medicine: medicineDetailsSchema.optional(),
  cosmetic: cosmeticDetailsSchema.optional(),
});

export const priceChangeSchema = z
  .object({ sellingPrice: moneySchema.optional(), costPrice: moneySchema.optional(), publicPrice: moneySchema.optional(), discountPercent: percent.optional() })
  .refine((v) => v.sellingPrice !== undefined || v.costPrice !== undefined || v.discountPercent !== undefined, 'nothing_to_change')
  // C-113: a price, or a public price with a discount
  .refine((v) => (v.publicPrice === undefined) === (v.discountPercent === undefined), { message: 'required', path: ['publicPrice'] })
  .refine((v) => v.discountPercent === undefined || v.sellingPrice === undefined, { message: 'price_or_discount', path: ['sellingPrice'] });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date');

// C-41
export const offerSchema = z
  .discriminatedUnion('offerType', [
    z.object({
      offerType: z.literal('discount'),
      productId: z.string().uuid(),
      discountPercent: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, 'invalid_percent'),
      startsOn: date.optional().nullable(),
      endsOn: date.optional().nullable(),
    }),
    z.object({
      offerType: z.literal('bonus'),
      productId: z.string().uuid(),
      buyQuantity: z.number().int().min(1).max(10000),
      freeQuantity: z.number().int().min(1).max(10000),
      startsOn: date.optional().nullable(),
      endsOn: date.optional().nullable(),
    }),
  ])
  .refine((v) => !v.startsOn || !v.endsOn || v.startsOn <= v.endsOn, { message: 'ends_before_start', path: ['endsOn'] })
  .refine((v) => v.offerType !== 'discount' || Number(v.discountPercent) > 0, { message: 'invalid_percent', path: ['discountPercent'] });

// Stock (C-09, C-10)
const reason = z.string().trim().min(1, 'reason_required').max(500);

export const adjustmentSchema = z
  .object({
    productId: z.string().uuid(),
    batchId: z.string().uuid().optional().nullable(),
    newBatch: z
      .object({ batchNumber: text(64), expiryDate: date })
      .optional()
      .nullable(),
    countedQuantity: z.number().int().min(0).max(10_000_000),
    reason,
  })
  .refine((v) => !(v.batchId && v.newBatch), { message: 'choose_one_batch', path: ['batchId'] });

export const DAMAGE_KINDS = ['damaged', 'lost'] as const;
export const damageSchema = z.object({
  productId: z.string().uuid(),
  batchId: z.string().uuid(),
  kind: z.enum(DAMAGE_KINDS),
  quantity: z.number().int().min(1).max(10_000_000),
  reason,
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type OfferInput = z.infer<typeof offerSchema>;
