import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comparableName } from '@cosmo/shared';
import * as z4 from 'zod/v4';
import { askAi, costUsd } from '../src/core/ai';
import { withTenant } from '../src/core/db';
import { matchAll, rememberNames, type AliasOwner } from '../src/modules/matching/matching.service';
import { fakeAi, newWholesaler, setup, uniquePhone } from './helpers';

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: Awaited<ReturnType<typeof newWholesaler>>;
let owner: AliasOwner;
let caller: { wholesalerId: string; userId: string };
const ids: Record<string, string> = {};

const rows = (...texts: string[]) => texts.map((text) => ({ text, barcode: null }));
const usage = () => withTenant(db, w.wholesalerId, (trx) => trx.selectFrom('ai_requests').selectAll().orderBy('created_at').execute());

beforeAll(async () => {
  w = await newWholesaler(ownerDb, app);
  const me = (await w.owner.get('/api/v1/me')).body;
  caller = { wholesalerId: w.wholesalerId, userId: me.userId };
  const brandId = (await w.owner.post('/api/v1/brands', { nameAr: 'جي اس كي', nameEn: 'GSK' })).body.id;
  const categoryId = (await w.owner.post('/api/v1/categories', { nameAr: 'مسكنات', nameEn: 'Pain' })).body.id;
  const dosageFormId = (await w.owner.post('/api/v1/dosage-forms', { nameAr: 'أقراص', nameEn: 'Tablets' })).body.id;
  const add = async (key: string, nameAr: string, nameEn: string, strength: string, barcode?: string) => {
    const r = await w.owner.post('/api/v1/products', {
      productType: 'medicine', nameAr, nameEn, brandId, categoryId, unit: 'box', packSize: '24', costPrice: '77.31', sellingPrice: '91.47', trackBatches: true,
      ...(barcode && { barcode }),
      medicine: { activeIngredient: 'Paracetamol', strength, dosageFormId, storage: 'room' },
    });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    ids[key] = r.body.id;
  };
  await add('extra', 'بانادول إكسترا', 'Panadol Extra', '500 mg', '6221000000017');
  await add('advance', 'بانادول أدفانس', 'Panadol Advance', '500 mg');
  await add('night', 'بانادول نايت', 'Panadol Night', '500 mg');
  await add('cong', 'كونجستال', 'Congestal', '650 mg');
  const c = await w.owner.post('/api/v1/customers', { businessName: 'صيدلية سرية', contactPerson: 'X', phone: uniquePhone(), address: 'Cairo' });
  const customers = (await w.owner.get('/api/v1/customers')).body.items;
  if (!customers?.length) throw new Error('no customer: ' + JSON.stringify(c.body));
  owner = { type: 'customer', id: customers[0].id };
});

describe('one spelling for a name', () => {
  it('Arabic letters, digits and punctuation are made the same', () => {
    expect(comparableName('بانادول إكسترا ٥٠٠مجم')).toBe(comparableName('بانادول اكسترا - 500 مجم'));
    expect(comparableName('PANADOL-Extra')).toBe('panadol extra');
    expect(comparableName(' - ')).toBe('');
  });
});

describe('matching without the LLM', () => {
  it('barcode, exact name, close names, and nothing close', async () => {
    const r = await matchAll(db, null, caller, 'shortage_list', owner, [
      { text: 'something else', barcode: '6221000000017' },
      ...rows('كونجستال ', 'بنادول', 'Panadol Extra 500 mg', 'زززز ققق', ''),
    ]);
    expect(r.unavailable).toBe('off');
    expect(r.results[0]).toMatchObject({ status: 'found', via: 'barcode', product: { id: ids.extra } });
    expect(r.results[1]).toMatchObject({ status: 'found', via: 'name', product: { id: ids.cong } });
    expect(r.results[2]!.status).toBe('choose');
    expect(r.results[2]!.candidates.map((p) => p.id).sort()).toEqual([ids.extra, ids.advance, ids.night].sort());
    expect(r.results[3]).toMatchObject({ status: 'found', product: { id: ids.extra } });
    expect(r.results[4]!.status).toBe('not_found');
    expect(r.results[5]!.status).toBe('not_found');
    expect(await usage()).toHaveLength(0);
  });

  it('a confirmed name is remembered for this owner only (C-97)', async () => {
    await withTenant(db, w.wholesalerId, (trx) => rememberNames(trx, caller, owner, [{ text: 'بنادول ازرق', productId: ids.night! }]));
    await withTenant(db, w.wholesalerId, (trx) => rememberNames(trx, caller, owner, [{ text: 'بنادول أزرق', productId: ids.advance! }]));
    const mine = await matchAll(db, null, caller, 'shortage_list', owner, rows('بنادول  أزرق'));
    expect(mine.results[0]).toMatchObject({ status: 'found', via: 'remembered', product: { id: ids.advance } });
    const other = await matchAll(db, null, caller, 'shortage_list', { type: 'supplier', id: owner.id }, rows('بنادول أزرق'));
    expect(other.results[0]!.status).toBe('choose');
  });

  it('a product or customer of another wholesaler cannot be remembered', async () => {
    const other = await newWholesaler(ownerDb, app);
    const them = { wholesalerId: other.wholesalerId, userId: (await other.owner.get('/api/v1/me')).body.userId };
    await expect(withTenant(db, other.wholesalerId, (trx) => rememberNames(trx, them, owner, [{ text: 'x', productId: ids.night! }]))).rejects.toThrow();
    await expect(
      withTenant(db, w.wholesalerId, (trx) => rememberNames(trx, caller, owner, [{ text: 'x', productId: '00000000-0000-4000-8000-000000000000' }])),
    ).rejects.toThrow();
  });
});

describe('with the LLM (C-95)', () => {
  it('is off until the owner switches it on, and only the owner can', async () => {
    const { ai, asked } = fakeAi(() => ({ rows: [] }));
    expect((await matchAll(db, ai, caller, 'shortage_list', owner, rows('بنادول'))).unavailable).toBe('off');
    expect(asked).toHaveLength(0);
    expect((await w.owner.get('/api/v1/settings')).body).toMatchObject({ aiEnabled: false, aiMonthlyLimitUsd: '5.00' });
    await w.owner.patch('/api/v1/settings', { aiMonthlyLimitUsd: '0.50' }).expect(400);
    await w.owner.patch('/api/v1/settings', { aiEnabled: true, aiMonthlyLimitUsd: '2' }).expect(200);
    expect((await matchAll(db, null, caller, 'shortage_list', owner, rows('بنادول'))).unavailable).toBe('not_configured');
  });

  it('can only choose an offered candidate, and sends no price or customer name', async () => {
    const { ai, asked } = fakeAi(() => ({
      rows: [
        { row: 1, candidate: 2, sure: true },
        { row: 2, candidate: 99, sure: true },
        { row: 3, candidate: 3, sure: false },
        { row: 77, candidate: 1, sure: true },
        { row: 1, candidate: 1, sure: true },
      ],
    }));
    const input = rows('بنادول', 'بنادول ٢', 'بنادول ٣', 'كونجستال');
    const plain = await matchAll(db, null, caller, 'shortage_list', owner, input);
    const r = await matchAll(db, ai, caller, 'shortage_list', owner, input);
    expect(r.unavailable).toBeNull();
    expect(r.results[0]).toMatchObject({ status: 'found', via: 'ai', product: { id: plain.results[0]!.candidates[1]!.id } });
    expect(r.results[1]).toEqual(plain.results[1]);
    expect(r.results[2]!.status).toBe('choose');
    expect(r.results[2]!.candidates[0]!.id).toBe(plain.results[2]!.candidates[2]!.id);
    const sent = JSON.stringify(asked);
    expect(sent).toContain('Panadol');
    for (const secret of ['77.31', '91.47', 'صيدلية سرية', 'كونجستال']) expect(sent).not.toContain(secret);
    expect((await usage()).at(-1)).toMatchObject({ result: 'ok', feature: 'shortage_list', input_tokens: 100, cost_usd: '0.010000' });
  });

  it('an unusable answer or a failed request changes nothing', async () => {
    const bad = fakeAi(() => null);
    const r = await matchAll(db, bad.ai, caller, 'shortage_list', owner, rows('بنادول'));
    expect(r).toMatchObject({ unavailable: 'failed', results: [{ status: 'choose' }] });
    expect((await usage()).at(-1)).toMatchObject({ result: 'failed', cost_usd: '0.010000' });
  });

  it('stops at the monthly limit, also for parallel requests, and last month does not count', async () => {
    const other = await newWholesaler(ownerDb, app);
    const them = { wholesalerId: other.wholesalerId, userId: (await other.owner.get('/api/v1/me')).body.userId };
    await other.owner.patch('/api/v1/settings', { aiEnabled: true, aiMonthlyLimitUsd: '2' }).expect(200);
    const q = { system: 's', text: 't', schema: z4.object({}), effort: 'low' as const };
    await withTenant(db, them.wholesalerId, (trx) => trx.insertInto('ai_requests').values({ wholesaler_id: them.wholesalerId, feature: 'shortage_list', model: 'm', cost_usd: '50', result: 'ok', requested_by: null, created_at: new Date(Date.now() - 40 * 86_400_000) }).execute());
    // The fake model has no price, so each request keeps the highest price aside: 0.80
    const { ai, asked } = fakeAi(() => ({}), 0.8);
    const parallel = await Promise.all([1, 2, 3, 4].map(() => askAi(db, ai, them, 'shortage_list', q)));
    expect(parallel.filter((x) => x.ok)).toHaveLength(2);
    expect(await askAi(db, ai, them, 'shortage_list', q)).toEqual({ ok: false, reason: 'over_limit' });
    expect(asked).toHaveLength(2);
  });

  it('knows the price of a model, and an unknown one counts as expensive', () => {
    expect(costUsd('claude-opus-5-5', 1_000_000, 1_000_000)).toBe(24);
    expect(costUsd('something-new', 1_000_000, 0)).toBe(10);
  });
});
