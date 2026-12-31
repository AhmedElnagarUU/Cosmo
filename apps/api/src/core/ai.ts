import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { sql } from 'kysely';
import type * as z4 from 'zod/v4';
import type { AiUnavailable } from '@cosmo/shared';
import { withTenant, type Db } from './db';
import { SpeechError, speechCostUsd, type SpeechClient, type SpeechFile } from './speech';

// The only place that talks to the LLM (C-95): AI suggests, code checks, a person confirms.
// Callers never talk to AiClient or SpeechClient directly. They use askAi or transcribe, which check
// the monthly limit first, and write one usage row for every request.

export interface AiFile {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  data: string;
}

export interface AiQuestion<T> {
  // Fixed instructions. Text from sheets and files belongs in `text`, never here.
  system: string;
  text: string;
  file?: AiFile;
  schema: z4.ZodType<T>;
  effort: 'low' | 'medium';
  // Shorter than the normal wait, when something else must still happen afterwards
  timeoutMs?: number;
}

export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

// output is null when the answer could not be used. It may still have cost money.
export interface AiAnswer<T> extends AiUsage {
  output: T | null;
}

export interface AiClient {
  model: string;
  ask<T>(q: AiQuestion<T>): Promise<AiAnswer<T>>;
}

const MAX_OUTPUT_TOKENS = 16_000;
// The website waits 120 seconds for the backend (apps/web/next.config.ts)
const TIMEOUT_MS = 100_000;

// US dollars for one million tokens. An unknown model counts as the most expensive one.
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-haiku-5-5': { input: 0.5, output: 2.5 },
};
const HIGHEST = { input: 10, output: 50 };

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model] ?? HIGHEST;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

// What one request may cost at most, kept aside while it runs so parallel requests cannot pass the limit
const worstCase = (model: string, q: AiQuestion<unknown>) => costUsd(model, (q.file ? 60_000 : 0) + Math.ceil((q.system.length + q.text.length) / 2), MAX_OUTPUT_TOKENS);

export function createAiClient(apiKey: string, model: string): AiClient {
  const client = new Anthropic({ apiKey, maxRetries: 1 });
  return {
    model,
    async ask(q) {
      const content: Anthropic.Beta.BetaContentBlockParam[] = [];
      if (q.file?.mediaType === 'application/pdf') {
        content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: q.file.data } });
      } else if (q.file) {
        content.push({ type: 'image', source: { type: 'base64', media_type: q.file.mediaType, data: q.file.data } });
      }
      content.push({ type: 'text', text: q.text });

      const res = await client.beta.messages.create(
        {
          model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: q.system,
          messages: [{ role: 'user', content }],
          output_config: { effort: q.effort, format: betaZodOutputFormat(q.schema) },
          // If a safety filter stops a harmless medicine list, another model answers. Haiku has no such fallback.
          ...(!model.includes('haiku') && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
        },
        { signal: AbortSignal.timeout(q.timeoutMs ?? TIMEOUT_MS) },
      );

      // With a fallback, each attempt is billed at the price of the model that ran it
      const runs = (res.usage.iterations ?? []).flatMap((i) => (i.type === 'message' || i.type === 'fallback_message' ? [i] : []));
      const parts = runs.length ? runs : [{ ...res.usage, model: res.model }];
      const usage: AiUsage = { model: res.model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
      for (const p of parts) {
        const input = p.input_tokens + (p.cache_creation_input_tokens ?? 0) + (p.cache_read_input_tokens ?? 0);
        usage.inputTokens += input;
        usage.outputTokens += p.output_tokens;
        usage.costUsd += costUsd(p.model ?? model, input, p.output_tokens);
      }

      if (res.stop_reason !== 'end_turn') return { ...usage, output: null };
      const text = res.content.filter((b) => b.type === 'text').at(-1)?.text ?? '';
      try {
        const parsed = q.schema.safeParse(JSON.parse(text));
        return { ...usage, output: parsed.success ? parsed.data : null };
      } catch {
        return { ...usage, output: null };
      }
    },
  };
}

export type AiOutcome<T> = { ok: true; output: T } | { ok: false; reason: AiUnavailable };

// Cost kept aside for requests that are running now, for each wholesaler
const running = new Map<string, number>();

// Two requests of one wholesaler never check the limit at the same moment
const queue = new Map<string, Promise<unknown>>();
async function oneAtATime<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const mine = (queue.get(key) ?? Promise.resolve()).then(fn, fn);
  queue.set(key, mine);
  try {
    return await mine;
  } finally {
    if (queue.get(key) === mine) queue.delete(key);
  }
}

export interface AiCaller {
  wholesalerId: string;
  userId: string;
}

// C-95: for one wholesaler. The same for everyone, and nobody has to set it.
export const AI_MONTHLY_LIMIT_USD = 5;

export async function aiState(db: Db, ai: { model: string } | null, wholesalerId: string) {
  const s = await withTenant(db, wholesalerId, async (trx) => {
    const used = await trx
      .selectFrom('ai_requests')
      .select((eb) => eb.fn.coalesce(eb.fn.sum<string>('cost_usd'), sql<string>`0`).as('total'))
      .where('created_at', '>=', monthStart)
      .executeTakeFirstOrThrow();
    return { limitUsd: AI_MONTHLY_LIMIT_USD, usedUsd: Number(used.total) };
  });
  const reason: AiUnavailable | null = !ai ? 'not_configured' : s.usedUsd >= s.limitUsd ? 'over_limit' : null;
  return { ...s, reason };
}

// The first moment of this month in the wholesaler's own time zone
export const monthStart = sql<Date>`(
  select date_trunc('month', now() at time zone w.time_zone) at time zone w.time_zone
  from wholesalers w where w.id = nullif(current_setting('app.wholesaler_id', true), '')::uuid
)`;

type AiFeature = 'shortage_list' | 'supplier_invoice';

// Every paid request goes through here: check the limit, keep the reserve aside, run, log, give the reserve back.
// `reserve` is the most the request may cost. `run` answers with what it did cost.
async function metered<T>(
  db: Db,
  service: { model: string } | null,
  caller: AiCaller,
  feature: AiFeature,
  reserve: number,
  run: () => Promise<{ usage: AiUsage; output: T | null }>,
): Promise<AiOutcome<T>> {
  const log = (result: 'ok' | 'failed' | 'over_limit', u: AiUsage) =>
    withTenant(db, caller.wholesalerId, (trx) =>
      trx
        .insertInto('ai_requests')
        .values({
          wholesaler_id: caller.wholesalerId,
          feature,
          model: u.model,
          input_tokens: u.inputTokens,
          output_tokens: u.outputTokens,
          cost_usd: u.costUsd.toFixed(6),
          result,
          requested_by: caller.userId,
        })
        .execute(),
    );

  const start = await oneAtATime(caller.wholesalerId, async () => {
    // Read before the database, so a request that ends in between is counted and never missed
    const kept = running.get(caller.wholesalerId) ?? 0;
    const state = await aiState(db, service, caller.wholesalerId);
    if (!state.reason && state.usedUsd + kept + reserve > state.limitUsd) return 'over_limit';
    if (!state.reason) running.set(caller.wholesalerId, (running.get(caller.wholesalerId) ?? 0) + reserve);
    return state.reason;
  });
  if (start === 'over_limit') await log('over_limit', { model: service?.model ?? '', inputTokens: 0, outputTokens: 0, costUsd: 0 });
  if (start || !service) return { ok: false, reason: start ?? 'not_configured' };

  try {
    let answer: { usage: AiUsage; output: T | null };
    try {
      answer = await run();
    } catch (e) {
      // Refused by the service: nothing was billed. No answer in time: it may be billed, so count the most.
      const status = e instanceof Anthropic.APIError || e instanceof SpeechError ? e.status : undefined;
      const refused = typeof status === 'number';
      console.error('AI request failed:', refused ? `status ${status}` : (e as Error).name);
      await log('failed', { model: service.model, inputTokens: 0, outputTokens: 0, costUsd: refused ? 0 : reserve });
      return { ok: false, reason: 'failed' };
    }
    await log(answer.output === null ? 'failed' : 'ok', answer.usage);
    return answer.output === null ? { ok: false, reason: 'failed' } : { ok: true, output: answer.output };
  } finally {
    const left = (running.get(caller.wholesalerId) ?? 0) - reserve;
    if (left > 1e-9) running.set(caller.wholesalerId, left);
    else running.delete(caller.wholesalerId);
  }
}

// Never call these inside a transaction: the service can take a minute, and a transaction would hold its locks.
// They never throw for an AI problem. The caller goes on without it and tells the person why.
export async function askAi<T>(db: Db, ai: AiClient | null, caller: AiCaller, feature: AiFeature, q: AiQuestion<T>): Promise<AiOutcome<T>> {
  return metered(db, ai, caller, feature, ai ? worstCase(ai.model, q) : 0, async () => {
    const { output, ...usage } = await ai!.ask(q);
    return { usage, output };
  });
}

// The longest a recording of this size can be: browsers record speech at 6,000 bits a second or more
const longestSeconds = (file: SpeechFile) => Math.max(20, (Buffer.byteLength(file.data, 'base64') * 8) / 6000);

// Speech to text (C-121)
export async function transcribe(db: Db, speech: SpeechClient | null, caller: AiCaller, feature: AiFeature, q: { file: SpeechFile; keyterms: string[] }): Promise<AiOutcome<string>> {
  const reserve = speechCostUsd(longestSeconds(q.file), q.keyterms.length);
  return metered(db, speech, caller, feature, reserve, async () => {
    const { text, seconds } = await speech!.transcribe(q);
    const costUsd = seconds === null ? reserve : speechCostUsd(seconds, q.keyterms.length);
    return { usage: { model: speech!.model, inputTokens: 0, outputTokens: 0, costUsd }, output: text };
  });
}
