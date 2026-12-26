import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { setup } from './helpers';

// Rules that every table must follow (docs/technical/01-database-design.md, 04-security.md).
// A new migration that forgets one fails here.

const { db, ownerDb } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});
const rows = async <T>(query: string) => (await sql.raw<T>(query).execute(ownerDb)).rows;

// Tables that belong to the platform, not to one wholesaler
const PLATFORM = ['platform_activity', 'platform_admins', 'platform_sessions', 'product_suggestions', 'schema_migrations', 'wholesalers'];

describe('every table', () => {
  it('belongs to a wholesaler, or is a known platform table', async () => {
    const found = await rows<{ t: string }>(`select c.relname as t from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
      and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'wholesaler_id' and a.attnotnull) order by 1`);
    expect(found.map((r) => r.t).filter((t) => !PLATFORM.includes(t))).toEqual([]);
  });

  // Two exceptions: sessions are read before the wholesaler is known, and platform_activity has its own rule (04-security.md)
  it('hides the rows of other wholesalers, also from the owner of the tables', async () => {
    const open = await rows<{ t: string }>(`select c.relname as t from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'wholesaler_id'
      where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and c.relname not in ('sessions', 'platform_activity')
      and not (c.relrowsecurity and c.relforcerowsecurity and exists (select 1 from pg_policy p where p.polrelid = c.oid and pg_get_expr(p.polqual, p.polrelid) like '%app.wholesaler_id%'))`);
    expect(open).toEqual([]);
  });

  it('never keeps money or time in an inexact type', async () => {
    const wrong = await rows(`select table_name, column_name, data_type from information_schema.columns where table_schema = 'public'
      and (data_type in ('real', 'double precision', 'money', 'timestamp without time zone')
        or (column_name ~ '(price|amount|total|credit|paid|cost)$' and data_type = 'numeric' and numeric_scale not in (2, 6)))`);
    expect(wrong).toEqual([]);
  });
});

describe('the platform setting (C-105)', () => {
  it('opens only these tables, and customers and products only for reading', async () => {
    const found = await rows<{ t: string; cmd: string }>(`select tablename as t, cmd from pg_policies where schemaname = 'public'
      and coalesce(qual, '') || coalesce(with_check, '') like '%app.platform%' order by 1, 2`);
    expect(found.map((r) => `${r.t} ${r.cmd}`)).toEqual([
      'customers SELECT', 'platform_activity ALL', 'platform_admins ALL', 'platform_sessions ALL', 'product_suggestions INSERT',
      'product_suggestions UPDATE', 'products SELECT', 'wholesalers INSERT', 'wholesalers UPDATE',
    ]);
  });
});

describe('the user of the app', () => {
  it('is not an administrator and owns nothing', async () => {
    expect(await rows(`select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname = 'cosmo_app'`)).toEqual([{ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false }]);
    expect(await rows(`select tablename from pg_tables where schemaname = 'public' and tableowner = 'cosmo_app'`)).toEqual([]);
  });

  it('cannot change or delete history', async () => {
    const history = ['activity_log', 'platform_activity', 'stock_movements', 'price_history', 'order_status_history', 'order_line_changes', 'refunds', 'ai_requests'];
    const wrong = await rows(`select t, p from unnest(array['${history.join("','")}']) t, unnest(array['UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('cosmo_app', t, p)`);
    expect(wrong).toEqual([]);
  });

  it('can delete only things that are not history', async () => {
    const found = await rows<{ t: string }>(`select relname as t from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and has_table_privilege('cosmo_app', oid, 'DELETE') order by 1`);
    // Adding a table here means that its rows may disappear. Documents, money, and stock never do (C-09).
    expect(found.map((r) => r.t)).toEqual(['closed_days', 'employee_roles', 'extra_field_values', 'invoice_lines', 'picks', 'platform_sessions', 'receipt_lines', 'sessions', 'trip_stops', 'trips', 'working_hours']);
  });
});
