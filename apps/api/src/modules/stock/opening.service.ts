import { sql } from 'kysely';
import type { z } from 'zod';
import { cellText, normalizeSearch, openingCell, readExpiry, readQuantity, type Bilingual, type OpeningFieldKey, type OpeningLine, type OpeningProducts, type OpeningReport, type openingStockSchema } from '@cosmo/shared';
import type { Trx } from '../../core/db';
import type { Actor } from '../../core/activity';
import { AppError } from '../../core/errors';
import { openStock, todayIn } from './stock.service';

// Opening stock from a sheet (C-116). Two parts: every row is read first, then each product is saved whole.
// A product with one bad row gets nothing. If it got half, its corrected row could not be added later.

type Input = z.output<typeof openingStockSchema>;
type Problem = { field: OpeningFieldKey | null; message: Bilingual };

const TEXT = {
  noProduct: { en: 'Write the barcode or the name of the product', ar: 'اكتب الباركود أو اسم المنتج' },
  notFound: { en: 'This product is not in Cosmo. Add it first', ar: 'هذا المنتج غير موجود في كوزمو. أضفه أولاً' },
  ambiguous: { en: 'More than one product has this name. Add the barcode or the pack size', ar: 'يوجد أكثر من منتج بهذا الاسم. أضف الباركود أو حجم العبوة' },
  twoNames: { en: 'The two names belong to two different products', ar: 'الاسم العربي والاسم الإنجليزي لمنتجين مختلفين' },
  otherPack: { en: 'This product has another pack size in Cosmo. Correct it, or add this pack as a new product', ar: 'حجم العبوة مختلف عن الموجود في كوزمو. صححه، أو أضف هذه العبوة كمنتج جديد' },
  off: { en: 'This product is switched off. Switch it on first', ar: 'هذا المنتج موقوف. فعّله أولاً' },
  noQuantity: { en: 'Write the quantity', ar: 'اكتب الكمية' },
  badQuantity: { en: 'Write a whole number, for example 120', ar: 'اكتب رقماً صحيحاً، مثل 120' },
  noBatch: { en: 'This product tracks batches: write the batch number', ar: 'هذا المنتج له تشغيلات: اكتب رقم التشغيلة' },
  longBatch: { en: 'This batch number is too long', ar: 'رقم التشغيلة طويل جداً' },
  noExpiry: { en: 'This product tracks batches: write the expiry date', ar: 'هذا المنتج له تشغيلات: اكتب تاريخ الصلاحية' },
  badExpiry: { en: 'Write the date like 31/05/2028 or 05/2028', ar: 'اكتب التاريخ بهذا الشكل: 31/05/2028 أو 05/2028' },
  past: { en: 'This batch is expired. Do not add it to the stock', ar: 'هذه التشغيلة منتهية الصلاحية. لا تضفها إلى المخزون' },
  far: { en: 'The expiry date is more than ten years away. Is it right?', ar: 'تاريخ الصلاحية بعد أكثر من عشر سنوات. هل هو صحيح؟' },
  notUsed: { en: 'This product does not track batches: the batch and the expiry date are not saved', ar: 'هذا المنتج بدون تشغيلات: لن يتم حفظ التشغيلة وتاريخ الصلاحية' },
  other: { en: 'Another row of this product has a problem, so this row is not added', ar: 'يوجد صف آخر لنفس المنتج به مشكلة، لذلك لن يُضاف هذا الصف' },
  failed: { en: 'This row could not be saved', ar: 'تعذر حفظ هذا الصف' },
} satisfies Record<string, Bilingual>;

const lastOfMonth = (date: string) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10);
const onlyMonth = (last: string): Bilingual => {
  const d = last.split('-').reverse().join('/');
  return { en: `The first day of the month. If the box shows only the month, write ${d}`, ar: `هذا أول يوم في الشهر. لو المكتوب على العلبة الشهر فقط، اكتب ${d}` };
};

// A product has started when its stock moved at least once, by any way
const started = (trx: Trx) => trx.selectFrom('stock_movements').select('product_id').distinct();

export async function openingProducts(trx: Trx): Promise<OpeningProducts> {
  const rows = await trx
    .selectFrom('products')
    .select(['name_ar', 'name_en', 'barcode', 'pack_size', 'track_batches'])
    .where('is_active', '=', true)
    .where('id', 'not in', started(trx))
    .orderBy(sql`lower(name_en)`)
    .execute();
  const { n } = await trx.selectFrom('products').select((eb) => eb.fn.countAll<string>().as('n')).where('is_active', '=', true).where('id', 'in', started(trx)).executeTakeFirstOrThrow();
  return { items: rows.map((p) => ({ nameAr: p.name_ar, nameEn: p.name_en, barcode: p.barcode, packSize: p.pack_size, trackBatches: p.track_batches })), already: Number(n) };
}

interface Product {
  id: string;
  name_ar: string;
  name_en: string;
  barcode: string | null;
  pack_size: string | null;
  track_batches: boolean;
  is_active: boolean;
}

// "24 tablets" and "٢٤ قرص" are the same pack: when both have numbers, only the numbers count
const packOf = (v: string | null | undefined) => {
  const s = normalizeSearch(cellText(v)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return s.match(/\d+/g)?.join('x') ?? s;
};

// By barcode, or by the names. The pack size must agree when both sides know it: 24 tablets are not 48.
function finder(products: Product[]) {
  const byBarcode = new Map(products.filter((p) => p.barcode).map((p) => [p.barcode!, p]));
  const byName = new Map<string, Set<Product>>();
  for (const p of products) {
    for (const n of [p.name_ar, p.name_en]) {
      const k = normalizeSearch(n);
      byName.set(k, (byName.get(k) ?? new Set()).add(p));
    }
  }
  return (values: Record<string, string>): Product | Problem => {
    const barcode = cellText(values.barcode).replace(/^'/, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    const names = [values.nameEn, values.nameAr].map((n) => normalizeSearch(cellText(n).replace(/^'/, ''))).filter(Boolean);
    if (!barcode && !names.length) return { field: null, message: TEXT.noProduct };
    const exact = barcode ? byBarcode.get(barcode) : undefined;
    if (exact) return exact.is_active ? exact : { field: 'barcode', message: TEXT.off };
    // A barcode that Cosmo does not know can only belong to a product without a barcode
    const lists = names.map((n) => [...(byName.get(n) ?? [])].filter((p) => !barcode || !p.barcode)).filter((l) => l.length);
    const field = barcode ? 'barcode' : cellText(values.nameEn) ? 'nameEn' : 'nameAr';
    if (!lists.length) return { field, message: TEXT.notFound };
    const both = lists[0]!.filter((p) => lists.every((l) => l.includes(p)));
    if (!both.length) return { field, message: TEXT.twoNames };
    const active = both.filter((p) => p.is_active);
    if (!active.length) return { field, message: TEXT.off };
    const pack = packOf(values.packSize);
    if (pack) {
      const same = active.filter((p) => packOf(p.pack_size) === pack);
      if (same.length === 1) return same[0]!;
      const unknown = active.filter((p) => !p.pack_size);
      if (!same.length && !unknown.length) return { field: 'packSize', message: TEXT.otherPack };
      if (!same.length && unknown.length === 1) return unknown[0]!;
    }
    if (active.length > 1) return { field: 'barcode', message: TEXT.ambiguous };
    return active[0]!;
  };
}

export async function runOpening(trx: Trx, actor: Actor, input: Input): Promise<Omit<OpeningReport, 'saved'>> {
  const w = await trx.selectFrom('wholesalers').select('time_zone').where('id', '=', actor.wholesalerId).executeTakeFirstOrThrow();
  const today = todayIn(w.time_zone);
  const find = finder(await trx.selectFrom('products').select(['id', 'name_ar', 'name_en', 'barcode', 'pack_size', 'track_batches', 'is_active']).execute());
  const has = new Set((await started(trx).execute()).map((r) => r.product_id));

  const report: Omit<OpeningReport, 'saved'> = { counts: { products: 0, units: 0, problems: 0 }, lines: [], already: [], problems: [], notices: [] };
  const badRows = new Set<number>();
  const fail = (row: number, ...problems: Problem[]) => {
    badRows.add(row);
    report.problems.push(...problems.map((p) => ({ row, ...p })));
  };
  const groups = new Map<string, { name: OpeningLine['name']; lines: OpeningLine[]; rows: number[]; bad: boolean }>();

  for (const { row, values } of input.rows) {
    const quantity = readQuantity(values.quantity);
    // None on the shelf: there is nothing to add
    if (quantity === 0) continue;
    const p = find(values);
    if ('message' in p) {
      fail(row, p);
      continue;
    }
    const name = { nameAr: p.name_ar, nameEn: p.name_en };
    if (has.has(p.id)) {
      report.already.push({ row, name });
      continue;
    }
    const group = groups.get(p.id) ?? { name, lines: [], rows: [], bad: false };
    groups.set(p.id, group);
    group.rows.push(row);

    const problems: Problem[] = [];
    if (quantity === undefined) problems.push({ field: 'quantity', message: TEXT.noQuantity });
    else if (quantity === null) problems.push({ field: 'quantity', message: TEXT.badQuantity });
    let batchNumber: string | null = openingCell(values.batchNumber).replace(/^'/, '');
    let expiryDate = readExpiry(values.expiryDate);
    if (p.track_batches) {
      if (!batchNumber) problems.push({ field: 'batchNumber', message: TEXT.noBatch });
      else if (batchNumber.length > 64) problems.push({ field: 'batchNumber', message: TEXT.longBatch });
      if (!expiryDate) problems.push({ field: 'expiryDate', message: openingCell(values.expiryDate) ? TEXT.badExpiry : TEXT.noExpiry });
      else {
        // Excel saves "05/2028" as the first day of May. The person looks, Cosmo does not guess.
        const last = /^\d{4}-\d{2}-01$/.test(openingCell(values.expiryDate)) ? lastOfMonth(expiryDate) : null;
        const month: Problem | null = last && last >= today ? { field: 'expiryDate', message: onlyMonth(last) } : null;
        if (expiryDate < today) problems.push(month ?? { field: 'expiryDate', message: TEXT.past });
        else if (month) report.notices.push({ row, ...month });
      }
      if (expiryDate && Number(expiryDate.slice(0, 4)) - Number(today.slice(0, 4)) > 10) report.notices.push({ row, field: 'expiryDate', message: TEXT.far });
    } else {
      if (batchNumber || openingCell(values.expiryDate)) report.notices.push({ row, field: null, message: TEXT.notUsed });
      batchNumber = null;
      expiryDate = null;
    }
    const twin = group.lines.find((l) => (l.batchNumber ?? '').toLowerCase() === (batchNumber ?? '').toLowerCase());
    if (twin && (batchNumber || !p.track_batches)) {
      problems.push({
        field: p.track_batches ? 'batchNumber' : null,
        message: p.track_batches
          ? { en: `Row ${twin.row} has the same batch of this product. Write it once`, ar: `الصف ${twin.row} فيه نفس التشغيلة لهذا المنتج. اكتبها مرة واحدة` }
          : { en: `Row ${twin.row} has the same product. Write it once`, ar: `الصف ${twin.row} فيه نفس المنتج. اكتبه مرة واحدة` },
      });
    }
    if (problems.length) {
      group.bad = true;
      fail(row, ...problems);
    }
    // Kept with its problem too, so a twin of it is found
    group.lines.push({ row, productId: p.id, name, packSize: p.pack_size, quantity: quantity ?? 0, batchNumber: batchNumber || null, expiryDate });
  }

  // Always in the same order, so two imports at the same moment never wait for each other
  for (const [productId, g] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!g.bad) {
      await sql`savepoint opening_product`.execute(trx);
      try {
        const added = await openStock(trx, actor, productId, g.lines, input.fileName || null);
        await sql`release savepoint opening_product`.execute(trx);
        if (added) {
          report.lines.push(...g.lines);
          report.counts.products += 1;
          report.counts.units += g.lines.reduce((n, l) => n + l.quantity, 0);
        } else report.already.push(...g.rows.map((row) => ({ row, name: g.name })));
        continue;
      } catch (e) {
        await sql`rollback to savepoint opening_product`.execute(trx);
        await sql`release savepoint opening_product`.execute(trx);
        if (!(e instanceof AppError)) console.error('opening stock failed', e);
        fail(g.rows[0]!, { field: null, message: e instanceof AppError ? e.text : TEXT.failed });
      }
    }
    for (const row of g.rows) if (!badRows.has(row)) fail(row, { field: null, message: TEXT.other });
  }
  report.counts.problems = badRows.size;
  for (const list of [report.lines, report.problems, report.already]) list.sort((a, b) => a.row - b.row);
  return report;
}
