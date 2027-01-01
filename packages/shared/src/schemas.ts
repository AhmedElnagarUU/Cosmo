import { z } from 'zod';
import { BOXES } from './boxes';
import { normalizePhone } from './phone';

// Shared input rules. The frontend uses them for quick messages.
// The backend always checks again, because it never trusts the client.

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'invalid_phone' });
      return z.NEVER;
    }
    return p;
  });

// C-security: at least 8 characters
export const passwordSchema = z.string().min(8, 'password_too_short').max(200);

const name = z.string().trim().min(1).max(200);
const optionalText = z.string().trim().max(500).optional().nullable();

export const loginSchema = z.object({
  loginCode: z.string().trim().toLowerCase().min(1).max(60),
  phone: phoneSchema,
  password: z.string().min(1).max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

export const forgotPasswordSchema = z.object({
  loginCode: z.string().trim().toLowerCase().min(1).max(60),
  phone: phoneSchema,
});

// The owner is not a box, so nobody can be made an owner here (C-22)
const boxes = z.array(z.enum(BOXES)).min(1).max(BOXES.length);

// C-123: a first and a last name. "عبد" and "أبو" begin a first name, so they do not count as one.
const fullName = name
  .transform((v) => v.replace(/\s+/g, ' '))
  .refine((v) => v.replace(/^(عبد|أبو|ابو) /, '').includes(' '), 'full_name_needed');

export const createEmployeeSchema = z.object({
  name: fullName,
  phone: phoneSchema,
  boxes,
});

export const updateEmployeeSchema = z
  .object({
    name: fullName.optional(),
    boxes: boxes.optional(),
  })
  .refine((v) => v.name !== undefined || v.boxes !== undefined, 'nothing_to_change');

export const createCustomerSchema = z.object({
  businessName: name,
  contactPerson: name,
  phone: phoneSchema,
  address: z.string().trim().min(1).max(500),
  area: optionalText,
});

export const updateCustomerSchema = z.object({
  businessName: name.optional(),
  contactPerson: name.optional(),
  phone: phoneSchema.optional(),
  address: z.string().trim().min(1).max(500).optional(),
  area: optionalText,
}).refine((v) => Object.values(v).some((x) => x !== undefined), 'nothing_to_change');

// C-26: only the owner changes these
export const customerCreditSchema = z.object({
  creditAllowed: z.boolean(),
  creditDays: z.number().int().min(1).max(365),
});

// Fixed values that were settings before (C-40)
export const DEFAULT_CREDIT_DAYS = 30; // C-26. The owner changes it for one customer.
export const NEAR_EXPIRY_MONTHS = 6; // C-45

export const updateSettingsSchema = z.object({
  // Money is sent as text with two decimals. null switches it off (C-76)
  minimumOrderValue: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'invalid_money')
    .nullable(),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'invalid_time');

// C-37: one row per open day. A missing day is closed.
export const workingHoursSchema = z
  .object({
    days: z
      .array(
        z
          .object({
            dayOfWeek: z.number().int().min(0).max(6),
            opensAt: time,
            closesAt: time,
          })
          .refine((d) => d.opensAt < d.closesAt, 'closes_before_opening'),
      )
      .max(7),
  })
  .refine(
    (v) => new Set(v.days.map((d) => d.dayOfWeek)).size === v.days.length,
    'day_repeated',
  );

export const closedDaySchema = z.object({
  closedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date'),
  note: optionalText,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type WorkingHoursInput = z.infer<typeof workingHoursSchema>;
