import { sql } from 'kysely';
import { loginCodeProblem, normalizePhone, normalizeSearch, type Role, type UpdateWholesalerInput, type WholesalerFilter } from '@cosmo/shared';
import { setTenant, withPlatform, type Db, type Trx } from '../../core/db';
import { logActivity } from '../../core/activity';
import { AppError, errors, type Text } from '../../core/errors';
import { hashPassword, temporaryPassword } from '../../core/passwords';
import { deleteSessionsOf } from '../../core/auth';
import { imageUrls } from '../catalog/images.service';
import { likeTerm } from '../catalog/suggestions.service';
import { logPlatform } from './platform.auth';

// Platform administration (docs/technical/02-api-design.md, area 13).
// Used by the platform panel and by the command-line scripts on the server. adminId is null for a script.
// The panel sees totals, customers, and product names (C-105): never prices, money, stock, orders, or invoices (C-99).

const invalid = (field: string, text: Text) => new AppError(400, 'VALIDATION_FAILED', text, { field });

const LOGIN_CODE_TEXT = {
  invalid_login_code: {
    en: 'The login code must be 3 to 60 characters: small English letters, numbers, and -. It cannot start or end with -',
    ar: 'كود الدخول من ٣ إلى ٦٠ حرفًا: حروف إنجليزية صغيرة وأرقام وعلامة -. ولا يبدأ أو ينتهي بعلامة -',
  },
  reserved_login_code: { en: 'This login code is reserved. Choose another one', ar: 'هذا الكود محجوز. اختر كودًا آخر' },
};

// Everything is saved together or not at all
export async function createWholesaler(
  db: Db,
  input: { name: string; loginCode: string; ownerName: string; ownerPhone: string; phone?: string | null; address?: string | null },
  adminId: string | null = null,
) {
  const phone = normalizePhone(input.ownerPhone);
  if (!phone) {
    throw invalid('ownerPhone', {
      en: 'The owner phone number is not a valid Egyptian mobile number',
      ar: 'رقم هاتف المالك ليس رقم موبايل مصريًا صحيحًا',
    });
  }
  const loginCode = input.loginCode.trim().toLowerCase();
  const problem = loginCodeProblem(loginCode);
  if (problem) throw invalid('loginCode', LOGIN_CODE_TEXT[problem]);

  const name = input.name.trim();
  const ownerName = input.ownerName.trim();
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);

  return withPlatform(db, async (trx) => {
    const wholesaler = await trx
      .insertInto('wholesalers')
      .values({ name, login_code: loginCode, phone: input.phone || null, address: input.address || null })
      .onConflict((c) => c.column('login_code').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!wholesaler) {
      throw errors.rule(
        { en: 'This login code is already used by another wholesaler', ar: 'هذا الكود مستخدم لتاجر آخر بالفعل' },
        { field: 'loginCode' },
      );
    }
    await setTenant(trx, wholesaler.id);
    await trx.insertInto('settings').values({ wholesaler_id: wholesaler.id }).execute();
    const user = await trx
      .insertInto('users')
      .values({ wholesaler_id: wholesaler.id, phone, password_hash: passwordHash, user_type: 'employee' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const employee = await trx
      .insertInto('employees')
      .values({ wholesaler_id: wholesaler.id, user_id: user.id, name: ownerName })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('employee_roles')
      .values({ employee_id: employee.id, role: 'owner' as Role, wholesaler_id: wholesaler.id })
      .execute();
    await logActivity(trx, { userId: null, wholesalerId: wholesaler.id }, {
      action: 'wholesaler_created',
      entityType: 'wholesaler',
      entityId: wholesaler.id,
      details: { by: 'platform' },
    });
    await logPlatform(trx, adminId, 'wholesaler_created', wholesaler.id);
    return { wholesalerId: wholesaler.id, name, loginCode, ownerPhone: phone, temporaryPassword: password };
  });
}

// ---- Totals ----

// Counts only, read with the setting of this one wholesaler
async function totalsOf(trx: Trx, w: { id: string; time_zone: string }) {
  await setTenant(trx, w.id);
  const { rows } = await sql<{ customers: string; employees: string; orders: string; last_activity: Date | null }>`
    select
      (select count(*) from customers where wholesaler_id = ${w.id} and is_active) as customers,
      (select count(*) from employees e join users u on u.id = e.user_id where e.wholesaler_id = ${w.id} and u.is_active) as employees,
      (select count(*) from orders where wholesaler_id = ${w.id}
        and placed_at >= date_trunc('month', now() at time zone ${w.time_zone}) at time zone ${w.time_zone}) as orders,
      greatest(
        (select max(last_login_at) from users where wholesaler_id = ${w.id}),
        (select max(created_at) from activity_log where wholesaler_id = ${w.id} and user_id is not null)
      ) as last_activity
  `.execute(trx);
  const r = rows[0]!;
  return {
    customers: Number(r.customers),
    employees: Number(r.employees),
    ordersThisMonth: Number(r.orders),
    lastActivityAt: r.last_activity,
  };
}

const WHOLESALER_COLUMNS = ['id', 'name', 'login_code', 'is_active', 'created_at', 'time_zone', 'phone', 'address'] as const;
type WholesalerRow = { id: string; name: string; login_code: string; is_active: boolean; created_at: Date; time_zone: string; phone: string | null; address: string | null };

const present = async (trx: Trx, w: WholesalerRow) => ({
  id: w.id,
  name: w.name,
  loginCode: w.login_code,
  isActive: w.is_active,
  createdAt: w.created_at,
  phone: w.phone,
  address: w.address,
  totals: await totalsOf(trx, w),
});

export async function listWholesalers(db: Db, input: { q: string; status: WholesalerFilter; limit: number; offset: number }) {
  return withPlatform(db, async (trx) => {
    let base = trx.selectFrom('wholesalers');
    if (input.status !== 'all') base = base.where('is_active', '=', input.status === 'active');
    const q = normalizeSearch(input.q);
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      // The same Arabic spellings as normalizeSearch, so "احمد" finds "أحمد"
      let name = sql`lower(name)`;
      for (const [from, to] of [['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ة', 'ه'], ['ى', 'ي']]) name = sql`replace(${name}, ${from}, ${to})`;
      base = base.where((eb) => eb.or([eb(sql<string>`${name}`, 'like', like), eb('login_code', 'like', like)]));
    }
    const rows = await base.select(WHOLESALER_COLUMNS).orderBy('created_at', 'desc').orderBy('id').limit(input.limit).offset(input.offset).execute();
    const count = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    const items = [];
    for (const w of rows) items.push(await present(trx, w));
    return { items, total: Number(count.n) };
  });
}

async function details(trx: Trx, id: string) {
  const w = await trx.selectFrom('wholesalers').select(WHOLESALER_COLUMNS).where('id', '=', id).executeTakeFirst();
  if (!w) throw errors.notFound();
  const result = await present(trx, w); // also sets the tenant for the owners below
  const owners = await trx
    .selectFrom('employees as e')
    .innerJoin('employee_roles as r', 'r.employee_id', 'e.id')
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .select(['u.id', 'e.name', 'u.phone', 'u.is_active'])
    .where('e.wholesaler_id', '=', id)
    .where('r.role', '=', 'owner')
    .orderBy('e.created_at')
    .execute();
  return { ...result, owners: owners.map((o) => ({ id: o.id, name: o.name, phone: o.phone, isActive: o.is_active })) };
}

export const getWholesaler = (db: Db, id: string) => withPlatform(db, (trx) => details(trx, id));

export async function updateWholesaler(db: Db, adminId: string, id: string, input: UpdateWholesalerInput) {
  return withPlatform(db, async (trx) => {
    const done = await trx.updateTable('wholesalers').set(input).where('id', '=', id).returning('id').executeTakeFirst();
    if (!done) throw errors.notFound();
    await logPlatform(trx, adminId, 'wholesaler_changed', id);
    return details(trx, id);
  });
}

// Stopping: nobody of this wholesaler can log in, and everyone is logged out now. All data is kept.
export async function setWholesalerActive(db: Db, adminId: string, id: string, active: boolean) {
  return withPlatform(db, async (trx) => {
    const changed = await trx
      .updateTable('wholesalers')
      .set({ is_active: active })
      .where('id', '=', id)
      .where('is_active', '=', !active)
      .returning('id')
      .executeTakeFirst();
    // Pressed twice: nothing to do, and nothing new in the logs
    if (changed) {
      await setTenant(trx, id);
      // Also when turning on, for a login that was saved at the same moment as the stop
      await trx.deleteFrom('sessions').where('wholesaler_id', '=', id).execute();
      const action = active ? 'wholesaler_activated' : 'wholesaler_stopped';
      await logActivity(trx, { userId: null, wholesalerId: id }, {
        action,
        entityType: 'wholesaler',
        entityId: id,
        details: { by: 'platform' },
        important: true,
      });
      await logPlatform(trx, adminId, action, id);
    }
    return details(trx, id);
  });
}

// ---- Owner password (C-87): set after calling the owner to check who they are ----

async function resetOwner(trx: Trx, adminId: string | null, wholesalerId: string, owner: { id: string; name: string }) {
  const password = temporaryPassword();
  await trx
    .updateTable('users')
    .set({ password_hash: await hashPassword(password), must_change_password: true, failed_logins: 0, locked_until: null, is_active: true })
    .where('id', '=', owner.id)
    .execute();
  await deleteSessionsOf(trx, owner.id);
  await logActivity(trx, { userId: null, wholesalerId }, {
    action: 'owner_password_reset',
    entityType: 'user',
    entityId: owner.id,
    details: { by: 'platform' },
    important: true,
  });
  await logPlatform(trx, adminId, 'owner_password_reset', wholesalerId, { owner: owner.name });
  return password;
}

const ownersIn = (trx: Trx, wholesalerId: string) =>
  trx
    .selectFrom('users as u')
    .innerJoin('employees as e', 'e.user_id', 'u.id')
    .innerJoin('employee_roles as r', 'r.employee_id', 'e.id')
    .select(['u.id', 'u.phone', 'u.is_active', 'e.name'])
    .where('u.wholesaler_id', '=', wholesalerId)
    .where('r.role', '=', 'owner');

// The script: by login code and phone
export async function resetOwnerPassword(db: Db, loginCode: string, ownerPhone: string) {
  const phone = normalizePhone(ownerPhone);
  if (!phone) throw invalid('ownerPhone', { en: 'The phone number is not valid', ar: 'رقم الهاتف غير صحيح' });
  return withPlatform(db, async (trx) => {
    const w = await trx.selectFrom('wholesalers').select('id').where('login_code', '=', loginCode.trim().toLowerCase()).executeTakeFirst();
    if (!w) throw new AppError(404, 'NOT_FOUND', { en: 'No wholesaler with this login code', ar: 'لا يوجد تاجر بهذا الكود' });
    await setTenant(trx, w.id);
    const owner = await ownersIn(trx, w.id).where('u.phone', '=', phone).executeTakeFirst();
    if (!owner) throw new AppError(404, 'NOT_FOUND', { en: 'No owner with this phone number', ar: 'لا يوجد مالك بهذا الرقم' });
    return { temporaryPassword: await resetOwner(trx, null, w.id, owner) };
  });
}

// The panel: by the owner picked on the wholesaler's page
export async function resetOwnerPasswordById(db: Db, adminId: string, wholesalerId: string, ownerId: string) {
  return withPlatform(db, async (trx) => {
    const w = await trx.selectFrom('wholesalers').select(['id', 'login_code']).where('id', '=', wholesalerId).executeTakeFirst();
    if (!w) throw errors.notFound();
    await setTenant(trx, w.id);
    const owner = await ownersIn(trx, w.id).where('u.id', '=', ownerId).executeTakeFirst();
    if (!owner) throw errors.notFound();
    // Another owner turned this account off. Opening it again is their choice, not ours.
    if (!owner.is_active) throw errors.rule({ en: 'This owner account is turned off', ar: 'حساب هذا المالك متوقف' });
    return { loginCode: w.login_code, phone: owner.phone, temporaryPassword: await resetOwner(trx, adminId, w.id, owner) };
  });
}

// ---- Numbers and lists across wholesalers (C-105) ----
export async function platformSummary(db: Db) {
  return withPlatform(db, async (trx) => {
    const { rows } = await sql<Record<string, number>>`
      select
        (select count(*)::int from wholesalers where is_active) as active,
        (select count(*)::int from wholesalers where not is_active) as stopped,
        (select count(*)::int from customers) as customers,
        (select count(distinct phone)::int from customers) as "uniqueCustomers",
        (select count(*)::int from products) as products,
        (select count(*)::int from product_suggestions) as suggestions,
        (select count(*)::int from product_suggestions where image_key is null) as "suggestionsWithoutImage"
    `.execute(trx);
    return rows[0]!;
  });
}

interface ListInput {
  q: string;
  wholesalerId?: string;
  suggestionId?: string;
  limit: number;
  offset: number;
}

export async function listAllCustomers(db: Db, input: ListInput) {
  return withPlatform(db, async (trx) => {
    let base = trx.selectFrom('customers as c').innerJoin('wholesalers as w', 'w.id', 'c.wholesaler_id');
    if (input.wholesalerId) base = base.where('c.wholesaler_id', '=', input.wholesalerId);
    const q = input.q.trim();
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      base = base.where((eb) => eb.or([eb('c.business_name', 'ilike', like), eb('c.contact_person', 'ilike', like), eb('c.phone', 'like', like)]));
    }
    const rows = await base
      .select(['c.id', 'c.business_name', 'c.contact_person', 'c.phone', 'c.address', 'c.area', 'c.is_active', 'c.created_at', 'w.id as wholesaler_id', 'w.name as wholesaler_name'])
      .orderBy('c.created_at', 'desc').orderBy('c.id').limit(input.limit).offset(input.offset).execute();
    const count = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    return {
      items: rows.map((c) => ({
        id: c.id, businessName: c.business_name, contactPerson: c.contact_person, phone: c.phone, address: c.address, area: c.area,
        isActive: c.is_active, createdAt: c.created_at, wholesaler: { id: c.wholesaler_id, name: c.wholesaler_name },
      })),
      total: Number(count.n),
    };
  });
}

// To look at only, and without prices. Each wholesaler manages its own products.
export async function listAllProducts(db: Db, input: ListInput) {
  return withPlatform(db, async (trx) => {
    let base = trx.selectFrom('products as p').innerJoin('wholesalers as w', 'w.id', 'p.wholesaler_id');
    if (input.wholesalerId) base = base.where('p.wholesaler_id', '=', input.wholesalerId);
    if (input.suggestionId) base = base.where('p.suggestion_id', '=', input.suggestionId);
    const like = likeTerm(input.q);
    if (like) base = base.where('p.search_text', 'like', like);
    const rows = await base
      .select(['p.id', 'p.product_type', 'p.name_ar', 'p.name_en', 'p.barcode', 'p.pack_size', 'p.image_key', 'p.is_active', 'w.id as wholesaler_id', 'w.name as wholesaler_name'])
      .orderBy(sql`lower(p.name_en)`).orderBy('p.id').limit(input.limit).offset(input.offset).execute();
    const count = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    return {
      items: rows.map((p) => ({
        id: p.id, productType: p.product_type, nameAr: p.name_ar, nameEn: p.name_en, barcode: p.barcode, packSize: p.pack_size,
        isActive: p.is_active, ...imageUrls(p.image_key), wholesaler: { id: p.wholesaler_id, name: p.wholesaler_name },
      })),
      total: Number(count.n),
    };
  });
}

// ---- Log ----

export async function listPlatformActivity(db: Db, limit: number, offset: number) {
  return withPlatform(db, async (trx) => {
    const rows = await trx
      .selectFrom('platform_activity as p')
      .leftJoin('platform_admins as a', 'a.id', 'p.admin_id')
      .leftJoin('wholesalers as w', 'w.id', 'p.wholesaler_id')
      .select(['p.id', 'p.action', 'p.details', 'p.at', 'a.name as admin_name', 'w.id as wholesaler_id', 'w.name as wholesaler_name'])
      .orderBy('p.at', 'desc')
      .orderBy('p.id')
      .limit(limit)
      .offset(offset)
      .execute();
    const count = await trx.selectFrom('platform_activity').select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    return {
      items: rows.map((p) => ({
        id: p.id,
        action: p.action,
        at: p.at,
        by: p.admin_name,
        wholesaler: p.wholesaler_id ? { id: p.wholesaler_id, name: p.wholesaler_name } : null,
        details: p.details,
      })),
      total: Number(count.n),
    };
  });
}
