import { normalizeSearch } from '@cosmo/shared';
import type { Db } from '../../core/db';
import { imageUrls } from './images.service';

// Names and photos the platform offers for the "add product" screen (docs/sub-plans/15-product-suggestions.md, C-106).
// They are managed in modules/platform/suggestions.service.ts.

export function likeTerm(q: string): string | null {
  const term = normalizeSearch(q);
  return term ? `%${term.replace(/[%_\\]/g, (m) => '\\' + m)}%` : null;
}

export async function searchSuggestions(db: Db, q: string) {
  const like = likeTerm(q);
  let query = db.selectFrom('product_suggestions').select(['id', 'name_ar', 'name_en', 'image_key']).where('is_active', '=', true);
  if (like) query = query.where('search_text', 'like', like);
  const rows = await query.orderBy('name_en').limit(20).execute();
  return rows.map((s) => ({ id: s.id, nameAr: s.name_ar, nameEn: s.name_en, ...imageUrls(s.image_key) }));
}
