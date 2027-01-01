import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import pg from 'pg';
import { logError } from './log';
import type { Database } from './schema';

// numeric comes back as text, so money is never turned into an inexact number
pg.types.setTypeParser(1700, (v) => v);
// date comes back as "2026-11-19", not as a JavaScript Date at midnight
pg.types.setTypeParser(1082, (v) => v);

export type Db = Kysely<Database>;
export type Trx = Transaction<Database>;

export function createDb(connectionString: string): Db {
  // When all connections are busy, a request fails after 10 seconds instead of waiting for ever
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 10_000 });
  // Without this, a database restart stops the whole server. The pool opens a new connection by itself.
  pool.on('error', (e) => logError('Database connection lost', e));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

// Runs fn in one transaction, with row level security set to this wholesaler
// (docs/technical/04-security.md, lock 2). Everything inside is saved together or not at all.
export async function withTenant<T>(
  db: Db,
  wholesalerId: string,
  fn: (trx: Trx) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await setTenant(trx, wholesalerId);
    return fn(trx);
  });
}

// For the rest of this transaction, only rows of this wholesaler are visible
export async function setTenant(trx: Trx, wholesalerId: string): Promise<void> {
  await sql`select set_config('app.wholesaler_id', ${wholesalerId}, true)`.execute(trx);
}

// Runs fn in one transaction that may use the platform tables and write to wholesalers.
// Only the platform module and its scripts use it (C-98). It opens customers and products of every
// wholesaler for reading (C-105). Anything else still needs setTenant, one wholesaler at a time.
export async function withPlatform<T>(db: Db, fn: (trx: Trx) => Promise<T>): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`select set_config('app.platform', 'on', true)`.execute(trx);
    return fn(trx);
  });
}
