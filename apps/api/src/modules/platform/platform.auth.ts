import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { passwordProblem, platformEmailSchema, type PlatformLoginInput } from '@cosmo/shared';
import {
  LOGIN_LOCK_MS, LOGIN_MAX_FAILURES, PLATFORM_COOKIE, PLATFORM_SESSION_MAX_MS, SESSION_IDLE_MS, config,
} from '../../core/config';
import { withPlatform, type Db, type Trx } from '../../core/db';
import { AppError, errors } from '../../core/errors';
import { hashPassword, hashToken, newSessionToken, temporaryPassword, verifyAgainstDummy, verifyPassword } from '../../core/passwords';
import { decryptSecret, encryptSecret, matchCode, newTotpSecret, otpauthUri, base32 } from './totp';

// Login of platform admins (docs/technical/04-security.md, section 9). It shares no table, cookie,
// or middleware with the login of wholesalers and their customers.

export interface PlatformContext {
  sessionId: string;
  adminId: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      platform?: PlatformContext;
    }
  }
}

export function platformAdmin(req: Request): PlatformContext {
  if (!req.platform) throw errors.notLoggedIn();
  return req.platform;
}

// details holds short facts for the log screen. Never passwords, codes, or secrets.
export async function logPlatform(
  trx: Trx,
  adminId: string | null,
  action: string,
  wholesalerId: string | null = null,
  details: Record<string, string> = {},
): Promise<void> {
  await trx
    .insertInto('platform_activity')
    .values({ admin_id: adminId, action, wholesaler_id: wholesalerId, details: JSON.stringify(details) })
    .execute();
}

// One answer for a wrong email, password, or code, and for a locked account,
// so nobody can find out which part was right or which emails exist.
const wrongPlatformLogin = () =>
  new AppError(401, 'NOT_LOGGED_IN', {
    en: 'The email, password, or code is wrong. After 5 wrong tries, login stops for 15 minutes',
    ar: 'البريد أو كلمة المرور أو الكود غير صحيح. بعد ٥ محاولات خاطئة يتوقف الدخول ١٥ دقيقة',
  });

function readCode(key: Buffer, admin: { id: string; totp_secret: string; totp_last_step: number }, code: string): number | null {
  try {
    return matchCode(decryptSecret(key, admin.id, admin.totp_secret), code, new Date(), admin.totp_last_step);
  } catch {
    console.error('Platform login: the authenticator secret cannot be read. If PLATFORM_KEY changed, run platform:reset-admin.');
    return null;
  }
}

export async function login(db: Db, key: Buffer, input: PlatformLoginInput): Promise<string> {
  const token = await withPlatform(db, async (trx) => {
    // The row stays locked until the end, so parallel tries are counted one by one
    // and only one of them can use the same code.
    const admin = await trx.selectFrom('platform_admins').selectAll().where('email', '=', input.email).forUpdate().executeTakeFirst();
    if (!admin) {
      await verifyAgainstDummy(input.password);
      return null;
    }
    // Both checks always run, so the time does not tell which one failed
    const passwordOk = await verifyPassword(admin.password_hash, input.password);
    const step = readCode(key, admin, input.code);
    if (!admin.is_active || (admin.locked_until && admin.locked_until > new Date())) return null;

    if (!passwordOk || step === null) {
      const failures = admin.failed_logins + 1;
      const lock = failures >= LOGIN_MAX_FAILURES;
      await trx
        .updateTable('platform_admins')
        .set(lock ? { failed_logins: 0, locked_until: new Date(Date.now() + LOGIN_LOCK_MS) } : { failed_logins: failures })
        .where('id', '=', admin.id)
        .execute();
      if (lock) await logPlatform(trx, admin.id, 'login_locked');
      return null;
    }

    const newToken = newSessionToken();
    const now = new Date();
    await trx
      .updateTable('platform_admins')
      .set({ failed_logins: 0, locked_until: null, last_login_at: now, totp_last_step: step })
      .where('id', '=', admin.id)
      .execute();
    await trx.deleteFrom('platform_sessions').where('expires_at', '<=', now).execute();
    await trx
      .insertInto('platform_sessions')
      .values({
        admin_id: admin.id,
        token_hash: hashToken(newToken),
        last_used_at: now,
        expires_at: new Date(now.getTime() + SESSION_IDLE_MS.platform),
      })
      .execute();
    await logPlatform(trx, admin.id, 'login');
    return newToken;
  });
  if (!token) throw wrongPlatformLogin();
  return token;
}

// Requests that still work before the first password change
const BEFORE_PASSWORD_CHANGE = new Set(['/me', '/logout', '/change-password']);

// Every platform route except login goes through this
export async function requirePlatformAdmin(req: Request, res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[PLATFORM_COOKIE];
  if (typeof token !== 'string' || token.length < 20) throw errors.notLoggedIn();
  const now = new Date();
  const s = await withPlatform(res.locals.db, async (trx) => {
    const row = await trx
      .selectFrom('platform_sessions as s')
      .innerJoin('platform_admins as a', 'a.id', 's.admin_id')
      .select(['s.id', 's.last_used_at', 's.created_at', 'a.id as admin_id', 'a.email', 'a.name', 'a.must_change_password'])
      .where('s.token_hash', '=', hashToken(token))
      .where('s.expires_at', '>', now)
      .where('s.created_at', '>', new Date(now.getTime() - PLATFORM_SESSION_MAX_MS))
      .where('a.is_active', '=', true)
      .executeTakeFirst();
    // Sliding expiry, written at most once a minute
    if (row && now.getTime() - row.last_used_at.getTime() > 60_000) {
      await trx
        .updateTable('platform_sessions')
        .set({ last_used_at: now, expires_at: new Date(now.getTime() + SESSION_IDLE_MS.platform) })
        .where('id', '=', row.id)
        .execute();
    }
    return row;
  });
  if (!s) throw errors.notLoggedIn();
  if (s.must_change_password && !BEFORE_PASSWORD_CHANGE.has(req.path)) throw errors.passwordChangeRequired();
  req.platform = { sessionId: s.id, adminId: s.admin_id, email: s.email, name: s.name, mustChangePassword: s.must_change_password };
  next();
}

export async function logout(db: Db, sessionId: string) {
  await withPlatform(db, (trx) => trx.deleteFrom('platform_sessions').where('id', '=', sessionId).execute());
}

export async function changePassword(db: Db, ctx: PlatformContext, currentPassword: string, newPassword: string) {
  await withPlatform(db, async (trx) => {
    const admin = await trx.selectFrom('platform_admins').select('password_hash').where('id', '=', ctx.adminId).forUpdate().executeTakeFirstOrThrow();
    if (!(await verifyPassword(admin.password_hash, currentPassword))) {
      throw errors.rule({ en: 'The current password is wrong', ar: 'كلمة المرور الحالية غير صحيحة' }, { field: 'currentPassword' });
    }
    if (currentPassword === newPassword) {
      throw errors.rule({ en: 'Choose a password different from the current one', ar: 'اختر كلمة مرور مختلفة عن الحالية' }, { field: 'newPassword' });
    }
    if (passwordProblem(newPassword, [ctx.email.split('@')[0]!])) throw errors.passwordTooEasy();
    await trx
      .updateTable('platform_admins')
      .set({ password_hash: await hashPassword(newPassword), must_change_password: false })
      .where('id', '=', ctx.adminId)
      .execute();
    await trx.deleteFrom('platform_sessions').where('admin_id', '=', ctx.adminId).where('id', '!=', ctx.sessionId).execute();
    await logPlatform(trx, ctx.adminId, 'password_changed');
  });
}

export function platformCookieOptions() {
  return { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' as const, path: '/api/v1/platform' };
}

// ---- Used only by the scripts on the server, which connect as the owner of the tables ----

function newLogin(key: Buffer, adminId: string, email: string) {
  const secret = newTotpSecret();
  return {
    temporaryPassword: temporaryPassword(16),
    encrypted: encryptSecret(key, adminId, secret),
    secret: base32(secret),
    uri: otpauthUri(email, secret),
  };
}

function readEmail(input: string): string {
  const email = platformEmailSchema.safeParse(input);
  if (!email.success) throw new AppError(400, 'VALIDATION_FAILED', { en: 'The email is not valid', ar: 'البريد الإلكتروني غير صحيح' });
  return email.data;
}

export async function createPlatformAdmin(db: Db, key: Buffer, input: { email: string; name: string }) {
  const email = readEmail(input.email);
  const id = randomUUID();
  const made = newLogin(key, id, email);
  const passwordHash = await hashPassword(made.temporaryPassword);
  await withPlatform(db, async (trx) => {
    const added = await trx
      .insertInto('platform_admins')
      .values({ id, email, name: input.name.trim(), password_hash: passwordHash, totp_secret: made.encrypted })
      .onConflict((c) => c.column('email').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!added) throw errors.rule({ en: 'There is already a platform admin with this email', ar: 'يوجد مدير منصة بهذا البريد بالفعل' });
    await logPlatform(trx, null, 'admin_created', null, { email });
  });
  return { email, temporaryPassword: made.temporaryPassword, secret: made.secret, uri: made.uri };
}

// For a lost phone or a forgotten password: everything new, and every session ends
export async function resetPlatformAdmin(db: Db, key: Buffer, emailInput: string) {
  const email = readEmail(emailInput);
  return withPlatform(db, async (trx) => {
    const admin = await trx.selectFrom('platform_admins').select('id').where('email', '=', email).executeTakeFirst();
    if (!admin) throw new AppError(404, 'NOT_FOUND', { en: 'There is no platform admin with this email', ar: 'لا يوجد مدير منصة بهذا البريد' });
    const made = newLogin(key, admin.id, email);
    await trx
      .updateTable('platform_admins')
      .set({
        password_hash: await hashPassword(made.temporaryPassword),
        must_change_password: true,
        totp_secret: made.encrypted,
        totp_last_step: 0,
        failed_logins: 0,
        locked_until: null,
      })
      .where('id', '=', admin.id)
      .execute();
    await trx.deleteFrom('platform_sessions').where('admin_id', '=', admin.id).execute();
    await logPlatform(trx, null, 'admin_reset', null, { email });
    return { email, temporaryPassword: made.temporaryPassword, secret: made.secret, uri: made.uri };
  });
}
