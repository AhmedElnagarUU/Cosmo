import { z } from 'zod';
import { phoneSchema } from './schemas';

// Input rules of the platform admin panel (/admin)

const text = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 300) =>
  z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const platformLoginSchema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(200),
  password: z.string().min(1).max(200),
  // Six digits from the authenticator app, or a backup code
  code: z.string().trim().min(6).max(20),
});

export const createWholesalerSchema = z.object({
  name: text(),
  loginCode: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/, 'invalid_login_code'),
  ownerName: text(),
  ownerPhone: phoneSchema,
  phone: optionalText(30),
  address: optionalText(),
});

export const updateWholesalerSchema = z.object({ name: text(), phone: optionalText(30), address: optionalText() });

export const suggestionSchema = z.object({ nameAr: text(), nameEn: text() });
export const updateSuggestionSchema = z
  .object({ nameAr: text().optional(), nameEn: text().optional(), isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'nothing_to_change');
