import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { sql } from 'kysely';
import { IMPORT_FIELDS, extraKey, importRequestSchema, normalizeSearch, type ImportReport, type ProductExport } from '@cosmo/shared';
import { validate } from '../../core/validation';
import { requireRoles } from '../../core/permissions';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { logActivity } from '../../core/activity';
import { config } from '../../core/config';
import { AppError } from '../../core/errors';
import { runImport } from './import.service';

// Product import and export (docs/workflows/12-product-import-and-export.md).
// Mounted before the catalog routes, so /products/export is not read as a product id.

export const IMPORT_PATHS = ['/api/v1/products/import', '/api/v1/products/import/preview'];
export const IMPORT_BODY_LIMIT = '4mb';
const EXPORT_MAX_ROWS = 20_000;

// Undoes the transaction of a preview, or of an import that still has problems
class Undo extends Error {
  constructor(public readonly report: Omit<ImportReport, 'saved'>) {
    super('undo');
  }
}

export function productSheetRoutes(): Router {
  const r = Router();

  const importLimit = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: config.isTest ? 1000 : 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.auth?.wholesalerId ?? 'anonymous',
    handler: () => {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', {
        en: 'Too many imports. Please try again in a few minutes',
        ar: 'محاولات استيراد كثيرة. حاول مرة أخرى بعد دقائق',
      });
    },
  });

  const run = (save: boolean) => async (req: Request, res: Response) => {
    const ctx = auth(req);
    const input = validate(importRequestSchema, req.body);
    const actor = actorOf(ctx);
    let report: ImportReport;
    try {
      const kept = await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
        const result = await runImport(trx, actor, ctx.roles, input);
        if (!save || (result.problems.length > 0 && !input.skipBadRows)) throw new Undo(result);
        if (result.counts.added + result.counts.updated > 0) {
          await logActivity(trx, actor, {
            action: 'products_imported',
            entityType: 'product',
            details: {
              fileName: input.fileName,
              mode: input.mode,
              added: result.counts.added,
              updated: result.counts.updated,
              alreadyInCosmo: result.counts.exists,
              skipped: result.counts.problems,
              newLists: result.newLists,
            },
          });
        }
        return result;
      });
      report = { saved: true, ...kept };
    } catch (e) {
      if (!(e instanceof Undo)) throw e;
      report = { saved: false, ...e.report };
    }
    res.json(report);
  };

  r.post('/products/import/preview', requireRoles('stock_manager'), importLimit, run(false));
  r.post('/products/import', requireRoles('stock_manager'), importLimit, run(true));

  // The same columns as the import template, so a person can export, edit, and import back
  r.get('/products/export', requireRoles('stock_manager'), async (req, res) => {
    const ctx = auth(req);
    const str = (k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string).trim() : '');
    const uuid = (k: string) => (/^[0-9a-f-]{36}$/i.test(str(k)) ? str(k) : undefined);
    const result = await withTenant(res.locals.db, ctx.wholesalerId, async (trx): Promise<ProductExport> => {
      let q = trx
        .selectFrom('products as p')
        .innerJoin('brands as b', 'b.id', 'p.brand_id')
        .innerJoin('categories as c', 'c.id', 'p.category_id')
        .leftJoin('medicine_details as m', 'm.product_id', 'p.id')
        .leftJoin('dosage_forms as d', 'd.id', 'm.dosage_form_id')
        .leftJoin('cosmetic_details as k', 'k.product_id', 'p.id');
      const status = str('status') || 'active';
      if (status !== 'all') q = q.where('p.is_active', '=', status !== 'inactive');
      const type = str('type');
      if (type === 'medicine' || type === 'cosmetic') q = q.where('p.product_type', '=', type);
      if (uuid('categoryId')) q = q.where('p.category_id', '=', uuid('categoryId')!);
      if (uuid('brandId')) q = q.where('p.brand_id', '=', uuid('brandId')!);
      const term = normalizeSearch(str('q').slice(0, 100));
      if (term) q = q.where('p.search_text', 'like', `%${term.replace(/[%_\\]/g, (m) => '\\' + m)}%`);

      const rows = await q
        .select([
          'p.id', 'p.product_type', 'p.name_ar', 'p.name_en', 'p.barcode', 'p.unit', 'p.pack_size', 'p.cost_price', 'p.selling_price',
          'p.description', 'p.track_batches', 'b.name_en as brand', 'c.name_en as category', 'm.active_ingredient', 'm.strength',
          'd.name_en as dosage_form', 'm.storage', 'm.public_price', 'm.registration_number', 'm.needs_prescription', 'k.shade_name',
          'k.shade_number', 'k.suitable_for', 'k.period_after_opening_months',
        ])
        .orderBy(sql`lower(p.name_en)`)
        .limit(EXPORT_MAX_ROWS)
        .execute();

      const fields = await trx
        .selectFrom('extra_fields')
        .select(['id', 'name_en', 'name_ar'])
        .where('is_active', '=', true)
        .orderBy('sort_order')
        .orderBy('created_at')
        .execute();
      const values = rows.length
        ? await trx
            .selectFrom('extra_field_values as v')
            .innerJoin('extra_fields as f', 'f.id', 'v.extra_field_id')
            .select(['v.product_id', 'v.extra_field_id', 'v.value'])
            .where('f.is_active', '=', true)
            .execute()
        : [];
      const byProduct = new Map<string, Record<string, string>>();
      for (const v of values) {
        const m = byProduct.get(v.product_id) ?? {};
        m[extraKey(v.extra_field_id)] = v.value;
        byProduct.set(v.product_id, m);
      }

      const yesNo = (b: boolean | null) => (b === null ? '' : b ? 'yes' : 'no');
      return {
        extraFields: fields.map((f) => ({ id: f.id, nameEn: f.name_en, nameAr: f.name_ar })),
        rows: rows.map((p) => {
          const cells: Record<string, string> = {
            productType: p.product_type,
            nameAr: p.name_ar,
            nameEn: p.name_en,
            barcode: p.barcode ?? '',
            brand: p.brand,
            category: p.category,
            unit: p.unit,
            packSize: p.pack_size,
            costPrice: p.cost_price,
            sellingPrice: p.selling_price,
            description: p.description ?? '',
            trackBatches: yesNo(p.track_batches),
            activeIngredient: p.active_ingredient ?? '',
            strength: p.strength ?? '',
            dosageForm: p.dosage_form ?? '',
            storage: p.storage ?? '',
            publicPrice: p.public_price ?? '',
            registrationNumber: p.registration_number ?? '',
            needsPrescription: yesNo(p.needs_prescription),
            shadeName: p.shade_name ?? '',
            shadeNumber: p.shade_number ?? '',
            suitableFor: p.suitable_for ?? '',
            periodAfterOpening: p.period_after_opening_months === null ? '' : String(p.period_after_opening_months),
          };
          // Every column of the template, in order, then the extra fields
          const out: Record<string, string> = {};
          for (const f of IMPORT_FIELDS) out[f.key] = cells[f.key] ?? '';
          for (const f of fields) out[extraKey(f.id)] = byProduct.get(p.id)?.[extraKey(f.id)] ?? '';
          return out;
        }),
      };
    });
    if (result.rows.length >= EXPORT_MAX_ROWS) res.setHeader('X-Export-Truncated', 'true');
    res.json(result);
  });

  return r;
}
