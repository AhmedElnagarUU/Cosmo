import { z } from 'zod';
import { phoneSchema } from './schemas';

// Input rules for the platform admin panel (docs/sub-plans/13-platform-admin-panel.md).

// Words that are, or may become, paths of the website. A wholesaler cannot use them as a login code.
export const RESERVED_LOGIN_CODES = [
  'about', 'account', 'admin', 'administrator', 'api', 'app', 'assets', 'auth', 'blog', 'change-password', 'contact',
  'cosmo', 'dashboard', 'forgot', 'health', 'help', 'home', 'icon', 'login', 'logout', 'mail', 'manifest', 'new',
  'platform', 'privacy', 'public', 'register', 'root', 'settings', 'signup', 'static', 'status', 'support', 'system',
  'terms', 'test', 'web', 'www',
];

export type LoginCodeProblem = 'invalid_login_code' | 'reserved_login_code';

// Same shape as the check on wholesalers.login_code in the database
export function loginCodeProblem(code: string): LoginCodeProblem | null {
  if (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(code)) return 'invalid_login_code';
  if (RESERVED_LOGIN_CODES.includes(code)) return 'reserved_login_code';
  return null;
}

export const platformEmailSchema = z.string().trim().toLowerCase().max(200).email('invalid_email');

export const platformLoginSchema = z.object({
  email: platformEmailSchema,
  password: z.string().min(1).max(200),
  // Authenticator apps show "123 456", and an Arabic keyboard may write ١٢٣٤٥٦
  code: z
    .string()
    .max(40)
    .transform((v) => v.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)))
    .refine((v) => /^\d{6}$/.test(v), 'invalid_code'),
});

const name = z.string().trim().min(1, 'required').max(200);

export const createWholesalerSchema = z.object({
  name,
  loginCode: z
    .string()
    .trim()
    .toLowerCase()
    .superRefine((v, ctx) => {
      const problem = loginCodeProblem(v);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    }),
  ownerName: name,
  ownerPhone: phoneSchema,
});

export const resetOwnerPasswordSchema = z.object({ ownerId: z.string().uuid() });

export const WHOLESALER_FILTERS = ['all', 'active', 'stopped'] as const;
export type WholesalerFilter = (typeof WHOLESALER_FILTERS)[number];

export type PlatformLoginInput = z.infer<typeof platformLoginSchema>;
export type CreateWholesalerInput = z.infer<typeof createWholesalerSchema>;
