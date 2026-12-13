import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTenant } from '../src/core/db';
import { firstLogin, newWholesaler, setup, uniquePhone, type Client } from './helpers';

// AI assistance, sub-plan 11 step 2 (docs/workflows/11-ai-assistance.md).
// The Anthropic SDK is replaced by a fake: no request leaves the test.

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

const { APIConnectionError } = await import('@anthropic-ai/sdk');
const { assertAiAllowed, recordAiUsage, checkAi } = await import('../src/modules/ai/ai.service');
const { matchRowsWithLlm, MATCH_ROWS_PER_CALL } = await import('../src/modules/ai/shortage-matcher');
const { costOf } = await import('../src/modules/ai/ai.config');

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

type W = Awaited<ReturnType<typeof newWholesaler>>;

function reply(answer: unknown, stopReason = 'end_turn') {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    stop_reason: stopReason,
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

async function employee(w: W, role: string): Promise<Client> {
  const phone = uniquePhone();
  const r = await w.owner.post('/api/v1/employees', { name: role, phone, roles: [role] });
  return firstLogin(app, w.loginCode, phone, r.body.temporaryPassword);
}

async function customer(w: W): Promise<Client> {
  const c = await w.owner.post('/api/v1/customers', { businessName: 'Pharmacy', contactPerson: 'X', phone: uniquePhone(), address: 'Y' });
  return firstLogin(app, w.loginCode, c.body.firstLogin.phone, c.body.firstLogin.temporaryPassword);
}

async function usageRows(w: W) {
  return withTenant(db, w.wholesalerId, (trx) => trx.selectFrom('ai_usage').selectAll().orderBy('created_at').execute());
}

beforeEach(() => {
  create.mockReset();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.AI_MODEL = 'claude-sonnet-5-5';
});

describe('cost', () => {
  it('counts dollars exactly from tokens', () => {
    expect(costOf('claude-sonnet-5-5', 1000, 200)).toBe('0.004000');
    expect(costOf('claude-sonnet-5-5', 1_000_000, 0)).toBe('2.000000');
    // An unknown model is counted at the highest price, never less
    expect(costOf('some-new-model', 1_000_000, 0)).toBe('4.000000');
  });
});

describe('AI settings (OWN-16)', () => {
  let w: W;
  beforeAll(async () => {
    w = await newWholesaler(ownerDb, app);
  });

  it('is off by default and only the owner sees and changes it', async () => {
    const r = await w.owner.get('/api/v1/ai/settings').expect(200);
    expect(r.body).toEqual({ enabled: false, monthlyLimitUsd: '10.00', configured: true });
    const sales = await employee(w, 'sales');
    await sales.get('/api/v1/ai/settings').expect(403);
    await sales.patch('/api/v1/ai/settings', { enabled: true }).expect(403);
    await sales.get('/api/v1/ai/usage').expect(403);
  });

  it('saves the switch and the limit, and checks the limit', async () => {
    await w.owner.patch('/api/v1/ai/settings', { monthlyLimitUsd: '-1' }).expect(400);
    await w.owner.patch('/api/v1/ai/settings', { monthlyLimitUsd: 'abc' }).expect(400);
    const r = await w.owner.patch('/api/v1/ai/settings', { enabled: true, monthlyLimitUsd: '25.50' }).expect(200);
    expect(r.body).toMatchObject({ enabled: true, monthlyLimitUsd: '25.50' });
    const again = await w.owner.patch('/api/v1/ai/settings', { enabled: false }).expect(200);
    expect(again.body).toMatchObject({ enabled: false, monthlyLimitUsd: '25.50' });
  });

  it('reports not configured without an API key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const r = await w.owner.get('/api/v1/ai/settings').expect(200);
    expect(r.body.configured).toBe(false);
  });
});

describe('the guard and the usage log', () => {
  let w: W;
  const scope = () => ({ db, wholesalerId: w.wholesalerId, userId: null });
  beforeAll(async () => {
    w = await newWholesaler(ownerDb, app);
  });

  it('refuses when off, without a key, and once the monthly limit is reached', async () => {
    await expect(assertAiAllowed(scope(), 'shortage_match')).rejects.toMatchObject({ reason: 'off' });
    await w.owner.patch('/api/v1/ai/settings', { enabled: true, monthlyLimitUsd: '0.01' }).expect(200);
    await expect(assertAiAllowed(scope(), 'shortage_match')).resolves.toBeUndefined();

    delete process.env.ANTHROPIC_API_KEY;
    expect(await checkAi(scope(), 'shortage_match')).toEqual({ allowed: false, reason: 'not_configured' });
    process.env.ANTHROPIC_API_KEY = 'test-key';

    // 0.004 + 0.004 is under 0.01; a third request reaches it
    for (let i = 0; i < 2; i++) {
      await recordAiUsage(scope(), { feature: 'shortage_match', model: 'claude-sonnet-5-5', inputTokens: 1000, outputTokens: 200, outcome: 'ok', items: 3 });
    }
    await expect(assertAiAllowed(scope(), 'invoice_read')).resolves.toBeUndefined();
    await recordAiUsage(scope(), { feature: 'invoice_read', model: 'claude-sonnet-5-5', inputTokens: 1000, outputTokens: 200, outcome: 'ok', items: 1 });
    // The limit is for all features together
    await expect(assertAiAllowed(scope(), 'shortage_read')).rejects.toMatchObject({ reason: 'limit_reached' });

    const usage = await w.owner.get('/api/v1/ai/usage').expect(200);
    expect(usage.body.limitUsd).toBe('0.01');
    expect(usage.body.spentUsd).toBe('0.01');
    expect(usage.body.features).toEqual([
      { feature: 'invoice_read', calls: 1, inputTokens: 1000, outputTokens: 200, costUsd: '0.00' },
      { feature: 'shortage_match', calls: 2, inputTokens: 2000, outputTokens: 400, costUsd: '0.01' },
    ]);
    expect(usage.body.recent).toHaveLength(3);
    expect(usage.body.recent[0]).toMatchObject({ model: 'claude-sonnet-5-5', costUsd: '0.004000', outcome: 'ok' });
  });

  it('keeps wholesalers apart', async () => {
    const other = await newWholesaler(ownerDb, app);
    const usage = await other.owner.get('/api/v1/ai/usage').expect(200);
    expect(usage.body.recent).toEqual([]);
    expect(usage.body.spentUsd).toBe('0.00');
  });
});

describe('matchRowsWithLlm', () => {
  let w: W;
  const scope = () => ({ db, wholesalerId: w.wholesalerId, userId: null });
  const panadol = { productId: '11111111-1111-1111-1111-111111111111', name: 'بنادول ٥٠٠ / Panadol 500', details: 'GSK · 24 tablets' };
  const extra = { productId: '22222222-2222-2222-2222-222222222222', name: 'بنادول اكسترا / Panadol Extra' };
  const congestal = { productId: '33333333-3333-3333-3333-333333333333', name: 'كونجستال / Congestal' };

  beforeAll(async () => {
    w = await newWholesaler(ownerDb, app);
  });

  it('makes no call and no log when AI is off', async () => {
    const r = await matchRowsWithLlm([{ text: 'بنادول' }], [[panadol]], scope());
    expect(r).toEqual({ matches: [{ productId: null, confidence: null }], calls: 0, skipped: 'off' });
    expect(create).not.toHaveBeenCalled();
    expect(await usageRows(w)).toHaveLength(0);
  });

  it('returns only products from each row’s own candidates', async () => {
    await w.owner.patch('/api/v1/ai/settings', { enabled: true, monthlyLimitUsd: '100' }).expect(200);
    create.mockResolvedValueOnce(
      reply({
        answers: [
          { row: 1, choice: 2, confidence: 'sure' }, // Panadol Extra
          { row: 2, choice: 5, confidence: 'sure' }, // there is no 5th candidate: refused
          { row: 3, choice: 0, confidence: 'unsure' }, // none
          { row: 9, choice: 1, confidence: 'sure' }, // a row we did not send: ignored
          { row: 1, choice: 1, confidence: 'sure' }, // a second answer for row 1: ignored
        ],
      }),
    );
    const r = await matchRowsWithLlm(
      [{ text: 'بنادول اكسترا ٣ علب' }, { text: 'كونجستال' }, { text: 'something else' }, { text: '   ' }, { text: 'no candidates' }],
      [[panadol, extra], [congestal], [panadol], [panadol], []],
      scope(),
    );
    expect(r.calls).toBe(1);
    expect(r.skipped).toBeNull();
    expect(r.matches).toEqual([
      { productId: extra.productId, confidence: 'sure' },
      { productId: null, confidence: null },
      { productId: null, confidence: null },
      { productId: null, confidence: null },
      { productId: null, confidence: null },
    ]);

    // What was sent: row text and candidate names by number. No product ids, no prices.
    const params = create.mock.calls[0]![0];
    expect(params.model).toBe('claude-sonnet-5-5');
    expect(params.output_config.format.type).toBe('json_schema');
    const sent = params.messages[0].content[0].text as string;
    expect(sent).toContain('بنادول اكسترا ٣ علب');
    expect(sent).toContain('Panadol Extra');
    expect(sent).not.toContain(panadol.productId);
    expect(sent).not.toContain('no candidates'); // nothing to choose from: not sent
    expect(JSON.parse(sent.replace(/<\/?rows>/g, ''))).toHaveLength(3);

    const log = await usageRows(w);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ feature: 'shortage_match', outcome: 'ok', items: 3, input_tokens: 1000, output_tokens: 200, cost_usd: '0.004000' });
  });

  it('splits many rows into several requests', async () => {
    create.mockImplementation(async () => reply({ answers: [{ row: 1, choice: 1, confidence: 'unsure' }] }));
    const n = MATCH_ROWS_PER_CALL + 5;
    const r = await matchRowsWithLlm(
      Array.from({ length: n }, (_, i) => ({ text: `row ${i}` })),
      Array.from({ length: n }, () => [panadol]),
      scope(),
    );
    expect(r.calls).toBe(2);
    expect(r.matches[0]).toEqual({ productId: panadol.productId, confidence: 'unsure' });
    expect(r.matches[MATCH_ROWS_PER_CALL]).toEqual({ productId: panadol.productId, confidence: 'unsure' });
    expect(r.matches[1]).toEqual({ productId: null, confidence: null });
  });

  it('carries on without AI when the LLM refuses, answers badly, or is down', async () => {
    const before = (await usageRows(w)).length;
    create
      .mockResolvedValueOnce(reply({ answers: [] }, 'refusal'))
      .mockResolvedValueOnce({ ...reply({}), content: [{ type: 'text', text: 'not json' }] })
      .mockRejectedValueOnce(new APIConnectionError({ message: 'down' }));
    for (let i = 0; i < 3; i++) {
      const r = await matchRowsWithLlm([{ text: 'بنادول' }], [[panadol]], scope());
      expect(r.matches).toEqual([{ productId: null, confidence: null }]);
    }
    const log = (await usageRows(w)).slice(before).map((u) => u.outcome);
    expect(log).toEqual(['refused', 'invalid', 'failed']);
  });

  it('stops when the limit is reached part way', async () => {
    await w.owner.patch('/api/v1/ai/settings', { monthlyLimitUsd: '0.00' }).expect(200);
    const r = await matchRowsWithLlm([{ text: 'بنادول' }], [[panadol]], scope());
    expect(r.skipped).toBe('limit_reached');
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /shortage-lists/read (CUS-17, SAL-06)', () => {
  let w: W;
  let pharmacy: Client;
  let sales: Client;
  // The smallest PNG: 1x1 pixel
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  beforeAll(async () => {
    w = await newWholesaler(ownerDb, app);
    pharmacy = await customer(w);
    sales = await employee(w, 'sales');
  });

  it('is refused with the reason while AI is off', async () => {
    const status = await pharmacy.get('/api/v1/ai/status').expect(200);
    expect(status.body).toEqual({ available: false, reason: 'off' });
    const r = await pharmacy.post('/api/v1/shortage-lists/read', { text: 'بنادول ٣' }).expect(409);
    expect(r.body.error.details).toEqual({ reason: 'off' });
    expect(create).not.toHaveBeenCalled();
  });

  it('reads pasted text into rows, checked by code', async () => {
    await w.owner.patch('/api/v1/ai/settings', { enabled: true }).expect(200);
    expect((await pharmacy.get('/api/v1/ai/status').expect(200)).body).toEqual({ available: true, reason: null });
    create.mockResolvedValueOnce(
      reply({
        rows: [
          { name: '  بنادول   اكسترا ', quantity: 3, barcode: '' },
          { name: 'Congestal', quantity: 0, barcode: '6221000000017' },
          { name: 'Augmentin 1g', quantity: -2, barcode: '12ab' },
          { name: '   ', quantity: 4, barcode: '' },
        ],
      }),
    );
    const r = await pharmacy.post('/api/v1/shortage-lists/read', { text: 'بنادول اكسترا ٣ علب\nكونجستال\nAugmentin 1g' }).expect(200);
    expect(r.body).toEqual({
      truncated: false,
      rows: [
        { rowNumber: 1, name: 'بنادول اكسترا', quantity: 3, barcode: null },
        { rowNumber: 2, name: 'Congestal', quantity: null, barcode: '6221000000017' },
        { rowNumber: 3, name: 'Augmentin 1g', quantity: null, barcode: null },
      ],
    });
    const log = await usageRows(w);
    expect(log.at(-1)).toMatchObject({ feature: 'shortage_read', outcome: 'ok', items: 3 });
  });

  it('reads a photo, sent to the LLM and not kept', async () => {
    create.mockResolvedValueOnce(reply({ rows: Array.from({ length: 205 }, (_, i) => ({ name: `P${i}`, quantity: 1, barcode: '' })) }));
    const r = await sales.post('/api/v1/shortage-lists/read', { image: { mediaType: 'image/png', data: png } }).expect(200);
    expect(r.body.rows).toHaveLength(200);
    expect(r.body.truncated).toBe(true);
    const block = create.mock.calls.at(-1)![0].messages[0].content[0];
    expect(block).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } });
    // The log has sizes and cost only
    const log = await usageRows(w);
    expect(JSON.stringify(log.at(-1))).not.toContain(png);
  });

  it('refuses a file that is not the image it claims to be', async () => {
    const r = await pharmacy.post('/api/v1/shortage-lists/read', { image: { mediaType: 'image/jpeg', data: png } }).expect(400);
    expect(r.body.error.details.fields).toEqual({ 'image.data': 'invalid_image' });
    await pharmacy.post('/api/v1/shortage-lists/read', { image: { mediaType: 'image/gif', data: png } }).expect(400);
    await pharmacy.post('/api/v1/shortage-lists/read', { text: '' }).expect(400);
  });

  it('says so when the LLM cannot read it', async () => {
    create.mockRejectedValueOnce(new APIConnectionError({ message: 'down' }));
    const r = await pharmacy.post('/api/v1/shortage-lists/read', { text: 'بنادول' }).expect(503);
    expect(r.body.error.details).toEqual({ reason: 'failed' });
  });

  it('is only for customers, sales, and the owner', async () => {
    const keeper = await employee(w, 'stock_manager');
    await keeper.post('/api/v1/shortage-lists/read', { text: 'بنادول' }).expect(403);
    await keeper.get('/api/v1/ai/status').expect(403);
  });
});
