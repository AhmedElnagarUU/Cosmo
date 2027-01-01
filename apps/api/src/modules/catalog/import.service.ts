import { sql } from 'kysely';
import type { z } from 'zod';
import {
  IMPORT_FIELDS,
  cellText,
  createProductSchema,
  extraIdOf,
  extraKey,
  isExtraKey,
  normalizeSearch,
  readDate,
  readMoney,
  readNumber,
  readProductType,
  readStorage,
  readWholeNumber,
  readYesNo,
  updateProductSchema,
  type Bilingual,
  type ImportFieldKey,
  type ImportProblem,
  type ImportReport,
  type ImportRowStatus,
  type Role,
  importRequestSchema,
} from '@cosmo/shared';
import type { Trx } from '../../core/db';
import { logError } from '../../core/log';
import type { Actor } from '../../core/activity';
import { AppError } from '../../core/errors';
import { changePrices, createProduct, getProduct, updateProduct } from './products.service';

// Product import (docs/workflows/12-product-import-and-export.md).
// Every row goes through the same code as the product form. Each row has its own savepoint,
// so one bad row does not undo the others. The caller decides whether the transaction is kept.

type ImportInput = z.output<typeof importRequestSchema>;
type ProductType = 'medicine' | 'cosmetic';

const FIELD_LABEL = new Map(IMPORT_FIELDS.map((f) => [f.key, f.label]));

const TEXT: Record<string, Bilingual> = {
  required: { en: 'This column is required', ar: 'هذا العمود مطلوب' },
  invalid: { en: 'This value is not valid', ar: 'هذه القيمة غير صحيحة' },
  invalid_money: { en: 'Write a price like 52.50', ar: 'اكتب السعر بهذا الشكل: 52.50' },
  invalid_yes_no: { en: 'Write yes or no', ar: 'اكتب نعم أو لا' },
  invalid_type: { en: 'Write medicine or cosmetic', ar: 'اكتب دواء أو تجميل' },
  invalid_storage: { en: 'Write room or fridge', ar: 'اكتب عادي أو ثلاجة' },
  invalid_number: { en: 'Write a number', ar: 'اكتب رقماً' },
  invalid_months: { en: 'Write a number of months from 1 to 120', ar: 'اكتب عدد شهور من ١ إلى ١٢٠' },
  invalid_date: { en: 'Write a date like 2026-12-31', ar: 'اكتب التاريخ بهذا الشكل: 2026-12-31' },
  invalid_choice: { en: 'This is not one of the choices of this field', ar: 'هذه القيمة ليست من اختيارات هذا الحقل' },
  invalid_barcode: { en: 'A barcode has only digits, letters, and -', ar: 'الباركود أرقام وحروف و - فقط' },
  too_long: { en: 'This text is too long', ar: 'هذا النص طويل جداً' },
  unknown_field: { en: 'This field is not used for this product type', ar: 'هذا الحقل غير مستخدم لهذا النوع' },
  ambiguous: {
    en: 'More than one product has this English name and pack size. Add the barcode',
    ar: 'يوجد أكثر من منتج بنفس الاسم الإنجليزي وحجم العبوة. أضف الباركود',
  },
  prices_ignored: {
    en: 'Prices were not changed: only the owner can change prices',
    ar: 'لم تتغير الأسعار: المالك فقط يمكنه تغيير الأسعار',
  },
  failed: { en: 'This row could not be saved', ar: 'تعذر حفظ هذا الصف' },
};

const LIST_NAME = {
  brands: { en: 'Brand', ar: 'العلامة التجارية' },
  categories: { en: 'Category', ar: 'الفئة' },
  dosage_forms: { en: 'Dosage form', ar: 'الشكل الدوائي' },
} as const;
type ListTable = keyof typeof LIST_NAME;

class RowProblem extends Error {
  constructor(public readonly problems: Array<{ field: string | null; message: Bilingual }>) {
    super('row problem');
  }
}

const problem = (field: string | null, code: string | Bilingual) => ({
  field,
  message: typeof code === 'string' ? (TEXT[code] ?? TEXT.invalid!) : code,
});

// Field names used by the product form and services, turned into import column keys
function columnOf(path: string): string | null {
  const map: Record<string, ImportFieldKey> = {
    brandId: 'brand',
    categoryId: 'category',
    'medicine.dosageFormId': 'dosageForm',
    'medicine.activeIngredient': 'activeIngredient',
    'medicine.strength': 'strength',
    'medicine.storage': 'storage',
    'medicine.publicPrice': 'publicPrice',
    'medicine.registrationNumber': 'registrationNumber',
    'medicine.needsPrescription': 'needsPrescription',
    'cosmetic.shadeName': 'shadeName',
    'cosmetic.shadeNumber': 'shadeNumber',
    'cosmetic.suitableFor': 'suitableFor',
    'cosmetic.periodAfterOpeningMonths': 'periodAfterOpening',
  };
  if (map[path]) return map[path];
  if (path.startsWith('extraValues.')) return extraKey(path.slice('extraValues.'.length));
  return FIELD_LABEL.has(path as ImportFieldKey) ? path : null;
}

function zodProblems(error: z.ZodError) {
  return error.issues.map((i) => {
    const code =
      i.code === 'too_small' || i.code === 'invalid_type' ? 'required' : i.code === 'too_big' ? 'too_long' : TEXT[i.message] ? i.message : 'invalid';
    return problem(columnOf(i.path.join('.')), code);
  });
}

function errorProblems(e: unknown) {
  if (e instanceof RowProblem) return e.problems;
  if (e instanceof AppError) {
    const fields = (e.details?.fields as Record<string, string> | undefined) ?? undefined;
    if (fields) return Object.entries(fields).map(([path, code]) => problem(columnOf(path), code));
    const field = typeof e.details?.field === 'string' ? columnOf(e.details.field) : null;
    return [problem(field, e.text)];
  }
  logError('import row failed', e);
  return [problem(null, 'failed')];
}

// ---- Reading one row

interface Parsed {
  productType: ProductType;
  text: Partial<Record<ImportFieldKey, string>>;
  barcode?: string;
  costPrice?: string;
  sellingPrice?: string;
  publicPrice?: string;
  trackBatches?: boolean;
  storage?: 'room' | 'fridge';
  needsPrescription?: boolean;
  periodAfterOpening?: number;
  extras: Record<string, string>;
}

interface ExtraField {
  id: string;
  field_type: 'text' | 'number' | 'yes_no' | 'date' | 'choice';
  choices: unknown;
  applies_to: 'medicine' | 'cosmetic' | 'both';
}

const TEXT_KEYS: ImportFieldKey[] = [
  'nameAr', 'nameEn', 'brand', 'category', 'unit', 'packSize', 'description', 'activeIngredient', 'strength', 'dosageForm',
  'registrationNumber', 'shadeName', 'shadeNumber', 'suitableFor',
];

function parseRow(values: Record<string, string>, extraFields: ExtraField[]): { parsed?: Parsed; problems: ReturnType<typeof problem>[] } {
  const problems: ReturnType<typeof problem>[] = [];
  const type = readProductType(values.productType);
  if (type === undefined) return { problems: [problem('productType', 'required')] };
  if (type === null) return { problems: [problem('productType', 'invalid_type')] };

  const p: Parsed = { productType: type, text: {}, extras: {} };
  for (const k of TEXT_KEYS) {
    const v = cellText(values[k]);
    if (v) p.text[k] = v;
  }

  const barcode = cellText(values.barcode).replace(/^'/, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (barcode) {
    if (!/^[0-9A-Za-z-]{1,64}$/.test(barcode)) problems.push(problem('barcode', 'invalid_barcode'));
    else p.barcode = barcode;
  }
  for (const k of ['costPrice', 'sellingPrice', 'publicPrice'] as const) {
    const v = readMoney(values[k]);
    if (v === null) problems.push(problem(k, 'invalid_money'));
    else if (v !== undefined) p[k] = v;
  }
  const track = readYesNo(values.trackBatches);
  if (track === null) problems.push(problem('trackBatches', 'invalid_yes_no'));
  else if (track !== undefined) p.trackBatches = track;

  if (type === 'medicine') {
    const storage = readStorage(values.storage);
    if (storage === null) problems.push(problem('storage', 'invalid_storage'));
    else if (storage) p.storage = storage;
    const rx = readYesNo(values.needsPrescription);
    if (rx === null) problems.push(problem('needsPrescription', 'invalid_yes_no'));
    else if (rx !== undefined) p.needsPrescription = rx;
  } else {
    const months = readWholeNumber(values.periodAfterOpening);
    if (months === null || (months !== undefined && (months < 1 || months > 120))) problems.push(problem('periodAfterOpening', 'invalid_months'));
    else if (months !== undefined) p.periodAfterOpening = months;
  }

  for (const [key, raw] of Object.entries(values)) {
    if (!isExtraKey(key)) continue;
    const f = extraFields.find((x) => x.id === extraIdOf(key));
    if (!f || (f.applies_to !== 'both' && f.applies_to !== type)) continue;
    const v = cellText(raw);
    if (!v) continue;
    let out: string | null | undefined = v;
    if (f.field_type === 'number') out = readNumber(v);
    if (f.field_type === 'date') out = readDate(v);
    if (f.field_type === 'yes_no') {
      const yn = readYesNo(v);
      out = yn === null ? null : yn ? 'yes' : 'no';
    }
    if (f.field_type === 'choice') out = (f.choices as string[]).find((c) => normalizeSearch(c) === normalizeSearch(v)) ?? null;
    if (out === null || out === undefined) problems.push(problem(key, `invalid_${f.field_type === 'yes_no' ? 'yes_no' : f.field_type}`));
    else p.extras[f.id] = out;
  }
  return { parsed: p, problems };
}

function missingForNew(p: Parsed) {
  const out: ReturnType<typeof problem>[] = [];
  for (const f of IMPORT_FIELDS) {
    const needed = f.required === 'always' || f.required === 'new' || (f.required === 'medicine' && p.productType === 'medicine');
    if (!needed || f.key === 'productType') continue;
    const has =
      f.key === 'costPrice' || f.key === 'sellingPrice' ? p[f.key] !== undefined : f.key === 'storage' ? p.storage !== undefined : p.text[f.key] !== undefined;
    if (!has) out.push(problem(f.key, 'required'));
  }
  return out;
}

// ---- Lists: brands, categories, dosage forms

interface ListEntry {
  id: string;
  name: string;
  active: boolean;
  appliesTo?: 'medicine' | 'cosmetic' | 'both';
}

class Lists {
  private maps: Record<ListTable, Map<string, ListEntry>> = { brands: new Map(), categories: new Map(), dosage_forms: new Map() };
  private pending: Array<{ table: ListTable; key: string; name: string }> = [];
  readonly created: Record<ListTable, string[]> = { brands: [], categories: [], dosage_forms: [] };

  constructor(
    private trx: Trx,
    private wholesalerId: string,
    private createMissing: boolean,
  ) {}

  async load() {
    for (const table of ['brands', 'dosage_forms'] as const) {
      const rows = await this.trx.selectFrom(table).select(['id', 'name_ar', 'name_en', 'is_active']).execute();
      for (const r of rows) this.add(table, { id: r.id, name: r.name_en, active: r.is_active }, [r.name_en, r.name_ar]);
    }
    const cats = await this.trx.selectFrom('categories').select(['id', 'name_ar', 'name_en', 'is_active', 'applies_to']).execute();
    for (const r of cats) this.add('categories', { id: r.id, name: r.name_en, active: r.is_active, appliesTo: r.applies_to }, [r.name_en, r.name_ar]);
  }

  private add(table: ListTable, entry: ListEntry, names: string[]) {
    for (const n of names) {
      const k = normalizeSearch(n);
      if (k && !this.maps[table].has(k)) this.maps[table].set(k, entry);
    }
  }

  async resolve(table: ListTable, field: ImportFieldKey, name: string, productType: ProductType): Promise<string> {
    const key = normalizeSearch(name);
    const label = LIST_NAME[table];
    const found = this.maps[table].get(key);
    if (found) {
      if (!found.active) {
        throw new RowProblem([problem(field, { en: `${label.en} "${name}" is inactive. Make it active first`, ar: `${label.ar} "${name}" غير نشطة. فعّلها أولاً` })]);
      }
      if (found.appliesTo && found.appliesTo !== 'both' && found.appliesTo !== productType) {
        throw new RowProblem([problem(field, { en: `Category "${name}" is not for this product type`, ar: `الفئة "${name}" غير مناسبة لنوع هذا المنتج` })]);
      }
      return found.id;
    }
    if (!this.createMissing) {
      throw new RowProblem([problem(field, { en: `${label.en} "${name}" is not in Cosmo`, ar: `${label.ar} "${name}" غير موجودة في كوزمو` })]);
    }
    const created = await this.trx
      .insertInto(table)
      .values({ wholesaler_id: this.wholesalerId, name_ar: name, name_en: name })
      .returning('id')
      .executeTakeFirstOrThrow();
    this.maps[table].set(key, { id: created.id, name, active: true, appliesTo: table === 'categories' ? 'both' : undefined });
    this.pending.push({ table, key, name });
    return created.id;
  }

  // The row was saved: keep what it created
  keep() {
    for (const p of this.pending) this.created[p.table].push(p.name);
    this.pending = [];
  }

  // The row was undone: forget what it created
  forget() {
    for (const p of this.pending) this.maps[p.table].delete(p.key);
    this.pending = [];
  }
}

// ---- Existing products

interface Existing {
  id: string;
  productType: ProductType;
}

const namePackKey = (nameEn: string, packSize: string) => `${normalizeSearch(nameEn)}|${normalizeSearch(packSize)}`;

export async function runImport(trx: Trx, actor: Actor, roles: Role[], input: ImportInput): Promise<Omit<ImportReport, 'saved'>> {
  const isOwner = roles.includes('owner');
  const lists = new Lists(trx, actor.wholesalerId, input.createMissingLists);
  await lists.load();
  const extraFields = (await trx
    .selectFrom('extra_fields')
    .select(['id', 'field_type', 'choices', 'applies_to'])
    .where('is_active', '=', true)
    .execute()) as ExtraField[];

  const byBarcode = new Map<string, Existing>();
  const byNamePack = new Map<string, Existing[]>();
  const products = await trx.selectFrom('products').select(['id', 'barcode', 'name_en', 'pack_size', 'product_type']).execute();
  const remember = (p: { id: string; barcode: string | null; name_en: string; pack_size: string; product_type: ProductType }) => {
    const e = { id: p.id, productType: p.product_type };
    if (p.barcode) byBarcode.set(p.barcode, e);
    const k = namePackKey(p.name_en, p.pack_size);
    byNamePack.set(k, [...(byNamePack.get(k) ?? []), e]);
  };
  products.forEach(remember);

  const report: Omit<ImportReport, 'saved'> = {
    counts: { added: 0, updated: 0, exists: 0, problems: 0 },
    rows: [],
    problems: [],
    notices: [],
    newLists: { brands: [], categories: [], dosageForms: [] },
  };
  const seenBarcode = new Map<string, number>();
  const seenNamePack = new Map<string, number>();
  const setStatus = (row: number, status: ImportRowStatus, productId?: string) => {
    report.rows.push({ row, status, ...(productId && { productId }) });
    if (status === 'problem') report.counts.problems += 1;
    else report.counts[status] += 1;
  };
  const fail = (row: number, problems: ReturnType<typeof problem>[]) => {
    report.problems.push(...problems.map((p): ImportProblem => ({ row, ...p })));
    setStatus(row, 'problem');
  };

  for (const { row, values } of input.rows) {
    const { parsed: p, problems } = parseRow(values, extraFields);
    if (!p) {
      fail(row, problems);
      continue;
    }
    if (problems.length) {
      // Show every problem of the row at once: also the empty columns a new product needs
      const known = p.barcode ? byBarcode.has(p.barcode) : false;
      const extra = known ? [] : missingForNew(p).filter((m) => !problems.some((x) => x.field === m.field));
      fail(row, [...problems, ...extra]);
      continue;
    }

    // The same product twice in one file
    const npKey = p.text.nameEn && p.text.packSize ? namePackKey(p.text.nameEn, p.text.packSize) : null;
    const twin = p.barcode ? seenBarcode.get(p.barcode) : npKey ? seenNamePack.get(npKey) : undefined;
    if (twin !== undefined) {
      fail(row, [
        problem(p.barcode ? 'barcode' : 'nameEn', {
          en: `Row ${twin} has the same product. Keep one of them`,
          ar: `الصف ${twin} فيه نفس المنتج. احتفظ بواحد منهما`,
        }),
      ]);
      continue;
    }
    if (p.barcode) seenBarcode.set(p.barcode, row);
    else if (npKey) seenNamePack.set(npKey, row);

    // Find the product in Cosmo: by barcode, or by English name + pack size when there is no barcode
    let existing: Existing | undefined;
    if (p.barcode) existing = byBarcode.get(p.barcode);
    else if (npKey) {
      const matches = byNamePack.get(npKey) ?? [];
      if (matches.length > 1) {
        fail(row, [problem('barcode', 'ambiguous')]);
        continue;
      }
      existing = matches[0];
    }

    if (existing && input.mode === 'add') {
      setStatus(row, 'exists', existing.id);
      continue;
    }
    if (existing && existing.productType !== p.productType) {
      fail(row, [
        problem('productType', {
          en: 'This product has another type in Cosmo. The type cannot change',
          ar: 'هذا المنتج له نوع آخر في كوزمو. لا يمكن تغيير النوع',
        }),
      ]);
      continue;
    }
    if (!existing) {
      const missing = missingForNew(p);
      if (missing.length) {
        fail(row, missing);
        continue;
      }
    }

    await sql`savepoint import_row`.execute(trx);
    try {
      if (existing) {
        await updateExisting(trx, actor, existing.id, p, lists, isOwner, (notice) => report.notices.push({ row, ...notice }));
        await sql`release savepoint import_row`.execute(trx);
        lists.keep();
        setStatus(row, 'updated', existing.id);
      } else {
        const id = await addNew(trx, actor, p, lists);
        await sql`release savepoint import_row`.execute(trx);
        lists.keep();
        remember({ id, barcode: p.barcode ?? null, name_en: p.text.nameEn!, pack_size: p.text.packSize!, product_type: p.productType });
        setStatus(row, 'added', id);
      }
    } catch (e) {
      await sql`rollback to savepoint import_row`.execute(trx);
      await sql`release savepoint import_row`.execute(trx);
      lists.forget();
      fail(row, errorProblems(e));
    }
  }

  report.newLists = { brands: lists.created.brands, categories: lists.created.categories, dosageForms: lists.created.dosage_forms };
  return report;
}

async function addNew(trx: Trx, actor: Actor, p: Parsed, lists: Lists): Promise<string> {
  const t = p.text;
  const brandId = await lists.resolve('brands', 'brand', t.brand!, p.productType);
  const categoryId = await lists.resolve('categories', 'category', t.category!, p.productType);
  const common = {
    nameAr: t.nameAr,
    nameEn: t.nameEn,
    barcode: p.barcode ?? null,
    brandId,
    categoryId,
    unit: t.unit,
    packSize: t.packSize,
    description: t.description ?? null,
    // Medicines usually have batches and expiry dates; cosmetics are often sold without
    trackBatches: p.trackBatches ?? p.productType === 'medicine',
    costPrice: p.costPrice,
    sellingPrice: p.sellingPrice,
    extraValues: p.extras,
  };
  const raw =
    p.productType === 'medicine'
      ? {
          productType: 'medicine',
          ...common,
          medicine: {
            activeIngredient: t.activeIngredient,
            strength: t.strength,
            dosageFormId: await lists.resolve('dosage_forms', 'dosageForm', t.dosageForm!, p.productType),
            storage: p.storage,
            publicPrice: p.publicPrice ?? null,
            registrationNumber: t.registrationNumber ?? null,
            needsPrescription: p.needsPrescription ?? null,
          },
        }
      : {
          productType: 'cosmetic',
          ...common,
          cosmetic: {
            shadeName: t.shadeName ?? null,
            shadeNumber: t.shadeNumber ?? null,
            suitableFor: t.suitableFor ?? null,
            periodAfterOpeningMonths: p.periodAfterOpening ?? null,
          },
        };
  const checked = createProductSchema.safeParse(raw);
  if (!checked.success) throw new RowProblem(zodProblems(checked.error));
  return createProduct(trx, actor, checked.data, { log: false });
}

// Empty cells keep what the product has now
async function updateExisting(
  trx: Trx,
  actor: Actor,
  id: string,
  p: Parsed,
  lists: Lists,
  isOwner: boolean,
  notice: (n: { field: string | null; message: Bilingual }) => void,
) {
  const cur = await getProduct(trx, actor.wholesalerId, { kind: 'employee', roles: ['owner'] }, id);
  const t = p.text;
  const raw = {
    nameAr: t.nameAr ?? cur.nameAr,
    nameEn: t.nameEn ?? cur.nameEn,
    barcode: p.barcode ?? cur.barcode,
    brandId: t.brand ? await lists.resolve('brands', 'brand', t.brand, p.productType) : cur.brandId,
    categoryId: t.category ? await lists.resolve('categories', 'category', t.category, p.productType) : cur.categoryId,
    unit: t.unit ?? cur.unit,
    packSize: t.packSize ?? cur.packSize,
    description: t.description ?? cur.description,
    ...(p.trackBatches !== undefined && { trackBatches: p.trackBatches }),
    extraValues: { ...cur.extraValues, ...p.extras },
    ...(cur.medicine && {
      medicine: {
        activeIngredient: t.activeIngredient ?? cur.medicine.activeIngredient,
        strength: t.strength ?? cur.medicine.strength,
        dosageFormId: t.dosageForm ? await lists.resolve('dosage_forms', 'dosageForm', t.dosageForm, p.productType) : cur.medicine.dosageFormId,
        storage: p.storage ?? cur.medicine.storage,
        publicPrice: p.publicPrice ?? cur.medicine.publicPrice,
        registrationNumber: t.registrationNumber ?? cur.medicine.registrationNumber ?? null,
        needsPrescription: p.needsPrescription ?? cur.medicine.needsPrescription,
      },
    }),
    ...(cur.cosmetic && {
      cosmetic: {
        shadeName: t.shadeName ?? cur.cosmetic.shadeName,
        shadeNumber: t.shadeNumber ?? cur.cosmetic.shadeNumber,
        suitableFor: t.suitableFor ?? cur.cosmetic.suitableFor,
        periodAfterOpeningMonths: p.periodAfterOpening ?? cur.cosmetic.periodAfterOpeningMonths,
      },
    }),
  };
  const checked = updateProductSchema.safeParse(raw);
  if (!checked.success) throw new RowProblem(zodProblems(checked.error));
  await updateProduct(trx, actor, id, checked.data, { log: false });

  // Prices: only the owner (C-64), through the price screen's code so price history is kept
  const prices = { sellingPrice: p.sellingPrice, costPrice: p.costPrice };
  const differs =
    (prices.sellingPrice !== undefined && Number(prices.sellingPrice) !== Number(cur.sellingPrice)) ||
    (prices.costPrice !== undefined && Number(prices.costPrice) !== Number(cur.costPrice));
  if (!differs) return;
  if (isOwner) await changePrices(trx, actor, id, prices);
  else notice(problem('sellingPrice', 'prices_ignored'));
}
