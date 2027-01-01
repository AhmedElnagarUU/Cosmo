import type { ErrorCode } from '@cosmo/shared';

export interface Text {
  en: string;
  ar: string;
}

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    public readonly text: Text,
    public readonly details?: Record<string, unknown>,
  ) {
    super(text.en);
  }
}

export const errors = {
  validation: (details: Record<string, unknown>) =>
    new AppError(400, 'VALIDATION_FAILED', { en: 'Some fields are not valid', ar: 'بعض البيانات غير صحيحة' }, details),
  notLoggedIn: () =>
    new AppError(401, 'NOT_LOGGED_IN', { en: 'Please log in', ar: 'من فضلك سجّل الدخول' }),
  // One answer for a wrong phone, a wrong password, and a locked account, so nobody learns which numbers have accounts.
  wrongLogin: () =>
    new AppError(401, 'NOT_LOGGED_IN', {
      en: 'The phone number or password is wrong. After 5 wrong tries, login stops for 15 minutes',
      ar: 'رقم الهاتف أو كلمة المرور غير صحيحة. بعد ٥ محاولات خاطئة يتوقف الدخول ١٥ دقيقة',
    }),
  temporaryPasswordEnded: () =>
    new AppError(401, 'NOT_LOGGED_IN', {
      en: 'This temporary password has ended. Ask for a new one',
      ar: 'انتهت صلاحية كلمة المرور المؤقتة. اطلب كلمة مرور جديدة',
    }),
  passwordTooEasy: (): AppError => errors.validation({ fields: { newPassword: 'password_too_easy' } }),
  alreadySaved: (amount: string): AppError =>
    errors.rule(
      { en: `The first try was already saved, with ${amount} EGP. Check the list before you save again`, ar: `المحاولة الأولى حُفظت بالفعل بمبلغ ${amount} جنيه. راجع القائمة قبل الحفظ مرة أخرى` },
      { saved: amount },
    ),
  wholesalerStopped: () =>
    new AppError(403, 'NOT_ALLOWED', { en: 'This warehouse is not available now', ar: 'هذا المخزن غير متاح حاليًا' }),
  passwordChangeRequired: () =>
    new AppError(401, 'PASSWORD_CHANGE_REQUIRED', {
      en: 'Please choose a new password first',
      ar: 'من فضلك اختر كلمة مرور جديدة أولاً',
    }),
  notAllowed: () =>
    new AppError(403, 'NOT_ALLOWED', { en: 'You are not allowed to do this', ar: 'غير مسموح لك بهذا الإجراء' }),
  notFound: () => new AppError(404, 'NOT_FOUND', { en: 'Not found', ar: 'غير موجود' }),
  tooManyAttempts: () =>
    new AppError(429, 'TOO_MANY_ATTEMPTS', {
      en: 'Too many attempts. Please try again in 15 minutes',
      ar: 'محاولات كثيرة. حاول مرة أخرى بعد ١٥ دقيقة',
    }),
  rule: (text: Text, details?: Record<string, unknown>) => new AppError(409, 'RULE_BROKEN', text, details),
};
