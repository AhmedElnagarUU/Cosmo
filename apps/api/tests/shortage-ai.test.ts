import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';

// Sub-plan 11, step 2: POST /shortage-lists/match asks the LLM about the rows that barcode,
// remembered names, and catalog search could not settle. The Anthropic SDK is replaced by a fake.

const create = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@anthropic-ai/sdk')>();
  class FakeAnthropic {
    static APIError = actual.APIError;
    messages = { create };
    constructor(_options: unknown) {}
  }
  return { ...actual, default: FakeAnthropic };
});

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

let w: Awaited<ReturnType<typeof newWholesaler>>;
let keeper: Client;
let pharmacy: Client;
const ids: Record<string, string> = {};

function reply(answer: unknown) {
  return {
    model: 'claude-sonnet-5-5',
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    usage: { input_tokens: 500, output_tokens: 50, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

// The rows of the request as the LLM saw them
function sentRows(call: number) {
  const text = create.mock.calls[call]![0].messages[0].content[0].text as string;
  return JSON.parse(text.replace(/<\/?rows>/g, '')) as Array<{ row: number; text: string; candidates: Array<{ number: number; name: string }> }>;
}

const match = (rows: Array<Record<string, unknown>>) =>
  pharmacy.post('/api/v1/shortage-lists/match', { rows: rows.map((r, i) => ({ row: i + 2, ...r })) }).expect(200);

beforeAll(async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  w = await newWholesaler(ownerDb, app);
  const phone = uniquePhone();
  const k = await w.owner.post('/api/v1/employees', { name: 'keeper', phone, roles: ['stock_manager'] });
  keeper = await firstLogin(app, w.loginCode, phone, k.body.temporaryPassword);
  const c = await w.owner.post('/api/v1/customers', { businessName: 'Pharmacy', contactPerson: 'X', phone: uniquePhone(), address: 'Y' });
  pharmacy = await firstLogin(app, w.loginCode, c.body.firstLogin.phone, c.body.firstLogin.temporaryPassword);
  const brandId = (await keeper.post('/api/v1/brands', { nameAr: 'ب', nameEn: 'B' })).body.id;
  const categoryId = (await keeper.post('/api/v1/categories', { nameAr: 'ف', nameEn: 'C' })).body.id;
  const base = { productType: 'cosmetic', brandId, categoryId, unit: 'box', packSize: '1', costPrice: '7.00', sellingPrice: '13.75', trackBatches: false, cosmetic: {} };
  for (const [key, nameAr, nameEn, stock] of [
    ['s200', 'شامبو سيلفر ٢٠٠ مل', 'Silver Shampoo 200 ml', 10],
    ['s400', 'شامبو سيلفر ٤٠٠ مل', 'Silver Shampoo 400 ml', 0],
    ['soap', 'صابونة زيتون', 'Olive Soap', 5],
  ] as const) {
    const r = await keeper.post('/api/v1/products', { ...base, nameAr, nameEn });
    ids[key] = r.body.id;
    if (stock) await keeper.post('/api/v1/stock/adjustments', { productId: r.body.id, countedQuantity: stock, reason: 'Opening' }).expect(201);
  }
});

beforeEach(() => {
  create.mockReset();
  process.env.ANTHROPIC_API_KEY = 'test-key';
});

describe('the LLM in the shortage list match (C-93, C-95)', () => {
  it('is not asked while AI is off, and step 1 answers as before', async () => {
    const r = await match([{ name: 'شامبو سيلفر' }, { name: 'صابونة زيتون' }]);
    expect(r.body.rows[0]).toMatchObject({ status: 'choose' });
    expect(r.body.rows[1]).toMatchObject({ status: 'found', matchedBy: 'name' });
    expect(r.body.ai).toEqual({ used: false, reason: 'off' });
    expect(create).not.toHaveBeenCalled();
  });

  it('chooses among the search candidates for the open rows only, and sends no price', async () => {
    await w.owner.patch('/api/v1/ai/settings', { enabled: true }).expect(200);
    create.mockResolvedValueOnce(
      reply({
        answers: [
          { row: 1, choice: 1, confidence: 'sure' },
          { row: 2, choice: 2, confidence: 'unsure' },
        ],
      }),
    );
    const r = await match([{ name: 'شامبو سيلفر صغير' }, { name: 'شامبو سلفر كبير' }, { name: 'صابونة زيتون' }]);
    expect(create).toHaveBeenCalledTimes(1);
    const sent = sentRows(0);
    // The settled row is not sent
    expect(sent.map((s) => s.text)).toEqual(['شامبو سيلفر صغير', 'شامبو سلفر كبير']);
    const raw = JSON.stringify(create.mock.calls[0]![0]);
    expect(raw).not.toContain('13.75');
    expect(raw).not.toContain('Pharmacy');

    const first = sent[0]!.candidates[0]!.name.includes('٢٠٠') ? ids.s200 : ids.s400;
    expect(r.body.rows[0]).toMatchObject({ status: 'found', matchedBy: 'ai', product: { id: first }, candidates: [] });
    // Not sure: the person chooses, the LLM's pick first
    const second = sent[1]!.candidates[1]!.name.includes('٢٠٠') ? ids.s200 : ids.s400;
    expect(r.body.rows[1]).toMatchObject({ status: 'choose', matchedBy: null });
    expect(r.body.rows[1].candidates[0].id).toBe(second);
    expect(r.body.rows[2]).toMatchObject({ status: 'found', matchedBy: 'name' });
    expect(r.body.ai).toEqual({ used: true, reason: null });
    expect(r.body.counts).toMatchObject({ found: 2, choose: 1 });
  });

  it('marks a sure match without stock as out of stock', async () => {
    create.mockImplementationOnce(async (params: { messages: Array<{ content: Array<{ text: string }> }> }) => {
      const rows = JSON.parse(params.messages[0]!.content[0]!.text.replace(/<\/?rows>/g, ''));
      const n = rows[0].candidates.find((c: { name: string }) => c.name.includes('٤٠٠')).number;
      return reply({ answers: [{ row: 1, choice: n, confidence: 'sure' }] });
    });
    const r = await match([{ name: 'شامبو سيلفر الكبيرة' }]);
    expect(r.body.rows[0]).toMatchObject({ status: 'out_of_stock', matchedBy: 'ai', product: { id: ids.s400, inStock: false } });
  });

  it('keeps the step 1 result when the LLM answers outside the candidates or is down', async () => {
    create.mockResolvedValueOnce(reply({ answers: [{ row: 1, choice: 7, confidence: 'sure' }] }));
    const r = await match([{ name: 'شامبو سيلفر' }]);
    expect(r.body.rows[0]).toMatchObject({ status: 'choose', matchedBy: null });
    expect(r.body.ai).toEqual({ used: true, reason: null });
  });
});
