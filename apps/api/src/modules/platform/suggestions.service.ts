import { normalizeSearch, type CreateSuggestionInput, type UpdateSuggestionInput } from '@cosmo/shared';
import { withPlatform, type Db, type Trx } from '../../core/db';
import { errors } from '../../core/errors';
import { deleteOldImage, imageUrls, storeImage } from '../catalog/images.service';
import { likeTerm } from '../catalog/suggestions.service';
import { logPlatform } from './platform.auth';

// The platform manages product suggestions (docs/sub-plans/15-product-suggestions.md, C-106): a name and a photo,
// nothing else. A wholesaler starts a product from one and owns the copy.

export async function listSuggestions(db: Db, input: { q: string; withoutImage: boolean; limit: number; offset: number }) {
  return withPlatform(db, async (trx) => {
    let base = trx.selectFrom('product_suggestions as s');
    const like = likeTerm(input.q);
    if (like) base = base.where('s.search_text', 'like', like);
    if (input.withoutImage) base = base.where('s.image_key', 'is', null);
    const rows = await base
      .select((eb) => [
        's.id', 's.name_ar', 's.name_en', 's.image_key', 's.is_active',
        eb.selectFrom('products').whereRef('products.suggestion_id', '=', 's.id')
          .select((e) => e.fn.count<string>('products.wholesaler_id').distinct().as('n')).as('used_by'),
      ])
      .orderBy('s.name_en').orderBy('s.id').limit(input.limit).offset(input.offset).execute();
    const count = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    return {
      items: rows.map((s) => ({ id: s.id, nameAr: s.name_ar, nameEn: s.name_en, isActive: s.is_active, usedBy: Number(s.used_by), ...imageUrls(s.image_key) })),
      total: Number(count.n),
    };
  });
}

const columns = (nameAr: string, nameEn: string) => ({
  name_ar: nameAr,
  name_en: nameEn,
  search_text: normalizeSearch(`${nameAr} ${nameEn}`),
  name_key: normalizeSearch(nameEn),
});

async function nameIsFree(trx: Trx, nameEn: string, exceptId?: string) {
  let q = trx.selectFrom('product_suggestions').select('id').where('name_key', '=', normalizeSearch(nameEn));
  if (exceptId) q = q.where('id', '!=', exceptId);
  if (await q.executeTakeFirst()) {
    throw errors.rule({ en: 'You already have a suggestion with this name', ar: 'لديك اقتراح بهذا الاسم بالفعل' }, { field: 'nameEn' });
  }
}

export async function createSuggestion(db: Db, adminId: string, input: CreateSuggestionInput) {
  return withPlatform(db, async (trx) => {
    await nameIsFree(trx, input.nameEn);
    const s = await trx.insertInto('product_suggestions').values(columns(input.nameAr, input.nameEn)).returning('id').executeTakeFirstOrThrow();
    await logPlatform(trx, adminId, 'suggestion_created', null, { name: input.nameEn });
    return { id: s.id };
  });
}

export async function updateSuggestion(db: Db, adminId: string, id: string, input: UpdateSuggestionInput) {
  return withPlatform(db, async (trx) => {
    const before = await trx.selectFrom('product_suggestions').select(['name_ar', 'name_en', 'is_active']).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!before) throw errors.notFound();
    const nameEn = input.nameEn ?? before.name_en;
    await nameIsFree(trx, nameEn, id);
    await trx
      .updateTable('product_suggestions')
      .set({ ...columns(input.nameAr ?? before.name_ar, nameEn), is_active: input.isActive ?? before.is_active, updated_at: new Date() })
      .where('id', '=', id)
      .execute();
    const action = input.isActive === undefined || input.isActive === before.is_active ? 'suggestion_changed' : input.isActive ? 'suggestion_shown' : 'suggestion_hidden';
    await logPlatform(trx, adminId, action, null, { name: nameEn });
    return { ok: true };
  });
}

// file is null to remove the photo. Products made earlier keep their own copy.
export async function setSuggestionImage(db: Db, adminId: string, id: string, file: Buffer | null) {
  const exists = await db.selectFrom('product_suggestions').select('id').where('id', '=', id).executeTakeFirst();
  if (!exists) throw errors.notFound();
  const key = file ? await storeImage(`suggestions/${id}`, file) : null;
  let old: string | null;
  try {
    old = await withPlatform(db, async (trx) => {
      const before = await trx.selectFrom('product_suggestions').select(['image_key', 'name_en']).where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      await trx.updateTable('product_suggestions').set({ image_key: key, updated_at: new Date() }).where('id', '=', id).execute();
      await logPlatform(trx, adminId, file ? 'suggestion_image_changed' : 'suggestion_image_removed', null, { name: before.name_en });
      return before.image_key;
    });
  } catch (e) {
    await deleteOldImage(key);
    throw e;
  }
  await deleteOldImage(old);
  return imageUrls(key);
}
