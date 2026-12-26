import type { NextFunction, Request, Response } from 'express';
import { sql } from 'kysely';
import { LOGIN_LOCK_MS, LOGIN_MAX_FAILURES, PLATFORM_SESSION_COOKIE, PLATFORM_SESSION_IDLE_MS, config } from '../../core/config';
import type { Db, Trx } from '../../core/db';
import { AppError, errors } from '../../core/errors';
import { hashPassword, hashToken, newSessionToken, temporaryPassword, verifyAgainstDummy, verifyPassword } from '../../core/passwords';
import { checkTotp, newTotpSecret } from './totp';

export interface PlatformAdmin {
  sessionId: string;
  id: string;
  name: string;
  email: string;
}

const wrong = () => new AppError(401, 'NOT_LOGGED_IN', { en: 'The email, password, or code is wrong', ar: 'البريد أو كلمة المرور أو الرمز غير صحيح' });

export async function logPlatform(
  db: Db | Trx,
  adminId: string | null,
  entry: { action: string; entityType: string; entityId?: string | null; details?: Record<string, unknown> },
) {
  await db
    .insertInto('platform_activity')
    .values({ admin_id: adminId, action: entry.action, entity_type: entry.entityType, entity_id: entry.entityId ?? null, details: JSON.stringify(entry.details ?? {}) })
    .execute();
}

const cleanCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function platformLogin(db: Db, input: { email: string; password: string; code: string }) {
  const outcome = await db.transaction().execute(async (trx) => {
    const admin = await trx.selectFrom('platform_admins').selectAll().where('email', '=', input.email).forUpdate().executeTakeFirst();
    if (!admin) {
      await verifyAgainstDummy(input.password);
      return 'wrong' as const;
    }
    if (admin.locked_until && new Date(admin.locked_until) > new Date()) return 'locked' as const;

    const passwordOk = await verifyPassword(admin.password_hash, input.password);
    const step = passwordOk ? checkTotp(admin.totp_secret, input.code, Number(admin.last_totp_step)) : null;
    let backupUsed = false;
    if (passwordOk && step === null) {
      const used = await trx
        .updateTable('platform_backup_codes')
        .set({ used_at: new Date() })
        .where('admin_id', '=', admin.id)
        .where('code_hash', '=', hashToken(cleanCode(input.code)))
        .where('used_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      backupUsed = !!used;
    }

    if (step === null && !backupUsed) {
      const failures = admin.failed_logins + 1;
      const lock = failures >= LOGIN_MAX_FAILURES;
      await trx
        .updateTable('platform_admins')
        .set({ failed_logins: lock ? 0 : failures, ...(lock && { locked_until: new Date(Date.now() + LOGIN_LOCK_MS) }) })
        .where('id', '=', admin.id)
        .execute();
      if (lock) await logPlatform(trx, admin.id, { action: 'login_locked', entityType: 'admin', entityId: admin.id });
      return lock ? ('locked' as const) : ('wrong' as const);
    }

    const token = newSessionToken();
    await trx
      .updateTable('platform_admins')
      .set({ failed_logins: 0, locked_until: null, last_login_at: new Date(), ...(step !== null && { last_totp_step: step }) })
      .where('id', '=', admin.id)
      .execute();
    await trx.deleteFrom('platform_sessions').where('expires_at', '<', sql<Date>`now()`).execute();
    await trx
      .insertInto('platform_sessions')
      .values({ admin_id: admin.id, token_hash: hashToken(token), expires_at: new Date(Date.now() + PLATFORM_SESSION_IDLE_MS) })
      .execute();
    await logPlatform(trx, admin.id, { action: 'login', entityType: 'admin', entityId: admin.id, details: { backupCode: backupUsed } });
    return { token };
  });
  if (outcome === 'locked') throw errors.tooManyAttempts();
  if (outcome === 'wrong') throw wrong();
  return outcome.token;
}

export function platformCookieOptions() {
  return { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' as const, path: '/api/v1/platform' };
}

export function requirePlatformAdmin(db: Db) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token: unknown = req.cookies?.[PLATFORM_SESSION_COOKIE];
    if (typeof token !== 'string' || token.length < 20) throw errors.notLoggedIn();
    // Reading the session also extends it by one hour
    const session = await db
      .updateTable('platform_sessions')
      .set({ expires_at: new Date(Date.now() + PLATFORM_SESSION_IDLE_MS) })
      .where('token_hash', '=', hashToken(token))
      .where('expires_at', '>', sql<Date>`now()`)
      .returning(['id', 'admin_id'])
      .executeTakeFirst();
    if (!session) throw errors.notLoggedIn();
    const admin = await db.selectFrom('platform_admins').select(['id', 'name', 'email']).where('id', '=', session.admin_id).executeTakeFirstOrThrow();
    res.locals.admin = { ...admin, sessionId: session.id } satisfies PlatformAdmin;
    next();
  };
}

export const adminOf = (res: Response) => res.locals.admin as PlatformAdmin;

// Creates an administrator, or gives an existing one a new password, authenticator key, and backup codes.
// Runs only from the server's command line, as the owner of the tables.
export async function setUpPlatformAdmin(ownerDb: Db, input: { email: string; name?: string }) {
  const email = input.email.trim().toLowerCase();
  const password = temporaryPassword(16);
  const secret = newTotpSecret();
  const codes = Array.from({ length: 8 }, () => cleanCode(temporaryPassword(12)));
  const password_hash = await hashPassword(password);
  await ownerDb.transaction().execute(async (trx) => {
    const old = await trx.selectFrom('platform_admins').select('id').where('email', '=', email).executeTakeFirst();
    let id: string;
    if (old) {
      id = old.id;
      await trx
        .updateTable('platform_admins')
        .set({ password_hash, totp_secret: secret, last_totp_step: 0, failed_logins: 0, locked_until: null, ...(input.name && { name: input.name }) })
        .where('id', '=', id)
        .execute();
      await trx.deleteFrom('platform_backup_codes').where('admin_id', '=', id).execute();
      await trx.deleteFrom('platform_sessions').where('admin_id', '=', id).execute();
    } else {
      if (!input.name) throw new Error('A new administrator needs a name');
      id = (await trx.insertInto('platform_admins').values({ email, name: input.name, password_hash, totp_secret: secret }).returning('id').executeTakeFirstOrThrow()).id;
    }
    await trx.insertInto('platform_backup_codes').values(codes.map((c) => ({ admin_id: id, code_hash: hashToken(c) }))).execute();
    await logPlatform(trx, null, { action: old ? 'admin_reset' : 'admin_created', entityType: 'admin', entityId: id });
  });
  return { email, password, secret, codes };
}
