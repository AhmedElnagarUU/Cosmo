import { sql } from 'kysely';
import {
  shortageBarcode,
  shortageNameKey,
  type ShortageMatchedBy,
  type ShortageMatchResult,
  type ShortageProduct,
  type ShortageRowResult,
  type ShortageRowStatus,
} from '@cosmo/shared';
import type { Trx } from '../../core/db';
import { errors } from '../../core/errors';

// Order from a shortage list, step 1 without the LLM (docs/sub-plans/11-order-from-shortage-list.md).
// Cheap and certain steps first: barcode, then names this customer confirmed before (C-97),
// then a catalog search with Arabic spellings made the same. Nothing is added to any cart here.

export interface MatchRow {
  row: number;
  name: string;
  barcode: string;
  quantity: number | null;
}

const CANDIDATES_SEARCHED = 10;
const CANDIDATES_SHOWN = 3;

interface ProductRow {
  id: string;
  name_ar: string;
  name_en: string;
  pack_size: string;
  barcode: string | null;
  search_text: string;
  on_hand_sellable: number;
  reserved: number;
}

function productsQuery(trx: Trx) {
  return trx
    .selectFrom('products as p')
    .innerJoin('product_stock as s', 's.product_id', 'p.id')
    .select(['p.id', 'p.name_ar', 'p.name_en', 'p.pack_size', 'p.barcode', 'p.search_text', 's.on_hand_sellable', 's.reserved'])
    // Customers order only active products (C-56)
    .where('p.is_active', '=', true);
}

// Customers see "in stock" or "out of stock", never quantities (C-56)
const out = (p: ProductRow): ShortageProduct => ({
  id: p.id,
  nameAr: p.name_ar,
  nameEn: p.name_en,
  packSize: p.pack_size,
  barcode: p.barcode,
  inStock: p.on_hand_sellable - p.reserved > 0,
});

const tokensOf = (key: string) => [...new Set(key.split(' ').filter((t) => t.length >= 2))];
const likeEscape = (t: string) => t.replace(/[%_\\]/g, (m) => '\\' + m);

// The closest products for one name. "found" only when the name is certain:
// the product's whole name, or the only product that holds every word of the row.
// pool: the up to 10 products the search found, for the LLM to choose among (step 2)
async function searchName(trx: Trx, key: string): Promise<{ product: ProductRow | null; candidates: ProductRow[]; pool: ProductRow[] }> {
  const tokens = tokensOf(key);
  if (!tokens.length) return { product: null, candidates: [], pool: [] };
  const patterns = tokens.map((t) => `%${likeEscape(t)}%`);
  const rows = (await productsQuery(trx)
    .select(sql<number>`word_similarity(${key}, p.search_text)`.as('score'))
    .where(sql<boolean>`p.search_text like any(${patterns}::text[])`)
    .orderBy('score', 'desc')
    .orderBy(sql`lower(p.name_en)`)
    .limit(CANDIDATES_SEARCHED)
    .execute()) as Array<ProductRow & { score: number }>;

  const scored = rows
    .map((p) => {
      const hits = tokens.filter((t) => p.search_text.includes(t)).length;
      return { p, all: hits === tokens.length, share: hits / tokens.length, score: Number(p.score) };
    })
    // A product that shares one common word out of many is noise
    .filter((x) => x.share >= 0.5 || x.score >= 0.3)
    .sort((a, b) => Number(b.all) - Number(a.all) || b.share - a.share || b.score - a.score);

  const exact = scored.filter((x) => shortageNameKey(x.p.name_ar) === key || shortageNameKey(x.p.name_en) === key);
  if (exact.length === 1) return { product: exact[0]!.p, candidates: [], pool: [] };
  const holdsAll = scored.filter((x) => x.all);
  if (holdsAll.length === 1) return { product: holdsAll[0]!.p, candidates: [], pool: [] };
  // The pool keeps every product found, best first, including those too weak to show:
  // the LLM can recognize a product that shares only part of a misspelled name
  const pool = [...scored.map((x) => x.p), ...rows.filter((p) => !scored.some((x) => x.p.id === p.id))];
  return { product: null, candidates: scored.slice(0, CANDIDATES_SHOWN).map((x) => x.p), pool };
}

export async function matchShortageList(trx: Trx, customerId: string, rows: MatchRow[]): Promise<ShortageMatchResult> {
  return (await matchShortageListWithPools(trx, customerId, rows)).result;
}

// Like matchShortageList, and also gives, per row still "choose" or "not found", the catalog
// candidates the search found. Step 2 (shortage.ai.ts) lets the LLM choose among them.
export async function matchShortageListWithPools(
  trx: Trx,
  customerId: string,
  rows: MatchRow[],
): Promise<{ result: ShortageMatchResult; pools: ShortageProduct[][] }> {
  // 1. Barcodes, all at once
  const barcodes = [...new Set(rows.map((r) => shortageBarcode(r.barcode)).filter(Boolean))];
  const byBarcode = new Map<string, ProductRow>();
  if (barcodes.length) {
    for (const p of await productsQuery(trx).where('p.barcode', 'in', barcodes).execute()) byBarcode.set(p.barcode!, p);
  }

  // 2. Names this customer confirmed before (C-97), all at once
  const keys = [...new Set(rows.map((r) => shortageNameKey(r.name)).filter(Boolean))];
  const remembered = new Map<string, ProductRow>();
  if (keys.length) {
    const found = await productsQuery(trx)
      .innerJoin('product_aliases as a', 'a.product_id', 'p.id')
      .select('a.alias_text')
      .where('a.owner_type', '=', 'customer')
      .where('a.owner_id', '=', customerId)
      .where('a.alias_text', 'in', keys)
      .execute();
    for (const p of found) remembered.set(p.alias_text, p);
  }

  // 3. Catalog search for the rest. The same name in two rows is searched once.
  const searched = new Map<string, Awaited<ReturnType<typeof searchName>>>();
  const results: ShortageRowResult[] = [];
  const pools: ShortageProduct[][] = [];
  for (const r of rows) {
    const key = shortageNameKey(r.name);
    let product: ProductRow | null = null;
    let matchedBy: ShortageMatchedBy | null = null;
    let candidates: ProductRow[] = [];
    let pool: ProductRow[] = [];

    const code = shortageBarcode(r.barcode);
    if (code && byBarcode.has(code)) [product, matchedBy] = [byBarcode.get(code)!, 'barcode'];
    else if (key && remembered.has(key)) [product, matchedBy] = [remembered.get(key)!, 'remembered'];
    else if (key) {
      if (!searched.has(key)) searched.set(key, await searchName(trx, key));
      const s = searched.get(key)!;
      if (s.product) {
        product = s.product;
        matchedBy = shortageNameKey(s.product.name_ar) === key || shortageNameKey(s.product.name_en) === key ? 'name' : 'search';
      } else [candidates, pool] = [s.candidates, s.pool];
    }

    let status: ShortageRowStatus;
    if (product) status = out(product).inStock ? 'found' : 'out_of_stock';
    else status = candidates.length ? 'choose' : 'not_found';

    results.push({
      row: r.row,
      name: r.name,
      barcode: r.barcode,
      quantity: r.quantity,
      status,
      matchedBy,
      product: product ? out(product) : null,
      candidates: candidates.map(out),
    });
    pools.push(pool.map(out));
  }

  return { result: { rows: results, counts: countRows(results) }, pools };
}

export function countRows(rows: ShortageRowResult[]): Record<ShortageRowStatus, number> {
  const counts: Record<ShortageRowStatus, number> = { found: 0, choose: 0, not_found: 0, out_of_stock: 0 };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

// Remembers the names the person confirmed for this customer (C-97). A name confirmed again
// for another product now points to the new one.
export async function rememberNames(trx: Trx, wholesalerId: string, customerId: string, userId: string, choices: Array<{ name: string; productId: string }>) {
  const byKey = new Map<string, string>();
  for (const c of choices) {
    const key = shortageNameKey(c.name);
    if (key) byKey.set(key, c.productId);
  }
  if (!byKey.size) return 0;
  const ids = [...new Set(byKey.values())];
  const active = await trx.selectFrom('products').select('id').where('id', 'in', ids).where('is_active', '=', true).execute();
  if (active.length !== ids.length) throw errors.notFound();
  await trx
    .insertInto('product_aliases')
    .values(
      [...byKey].map(([alias, productId]) => ({
        wholesaler_id: wholesalerId,
        owner_type: 'customer' as const,
        owner_id: customerId,
        alias_text: alias.slice(0, 200),
        product_id: productId,
        confirmed_by: userId,
      })),
    )
    .onConflict((oc) =>
      oc.columns(['wholesaler_id', 'owner_type', 'owner_id', 'alias_text']).doUpdateSet((eb) => ({
        product_id: eb.ref('excluded.product_id'),
        confirmed_by: eb.ref('excluded.confirmed_by'),
        confirmed_at: sql`now()`,
      })),
    )
    .execute();
  return byKey.size;
}
