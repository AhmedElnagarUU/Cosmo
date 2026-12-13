import { sql } from 'kysely';
import {
  AI_DEFAULT_MONTHLY_LIMIT,
  type AiBlockReason,
  type AiFeature,
  type AiOutcome,
  type AiSettings,
  type AiUsageSummary,
  type UpdateAiSettingsInput,
} from '@cosmo/shared';
import { withTenant, type Db, type Trx } from '../../core/db';
import { AppError } from '../../core/errors';
import { logActivity } from '../../core/activity';
import { aiConfig, costOf } from './ai.config';

// The AI switch, the monthly limit, and the usage log (C-95, OWN-16).
// Every AI feature (sub-plans 11 and 12) goes through assertAiAllowed before a call
// and recordAiUsage after it. llm.ts does both around each request.

// Who is asking. AI calls are made outside a database transaction, so a slow LLM
// never holds database locks; each step below opens its own short transaction.
export interface AiScope {
  db: Db;
  wholesalerId: string;
  userId: string | null;
}

const blockedText: Record<AiBlockReason, { en: string; ar: string }> = {
  off: { en: 'AI assistance is switched off', ar: 'المساعدة بالذكاء الاصطناعي متوقفة' },
  limit_reached: {
    en: 'The monthly AI limit is reached. AI will work again next month',
    ar: 'تم الوصول إلى الحد الشهري للذكاء الاصطناعي. سيعمل مرة أخرى الشهر القادم',
  },
  not_configured: { en: 'AI assistance is not set up on the server', ar: 'المساعدة بالذكاء الاصطناعي غير مجهزة على الخادم' },
};

export class AiNotAllowedError extends AppError {
  constructor(public readonly reason: AiBlockReason) {
    super(409, 'RULE_BROKEN', blockedText[reason], { reason });
  }
}

async function readSettings(trx: Trx): Promise<{ enabled: boolean; monthlyLimitUsd: string }> {
  const row = await trx.selectFrom('ai_settings').select(['enabled', 'monthly_limit_usd']).executeTakeFirst();
  // No row: AI is off by default (C-95)
  return { enabled: row?.enabled ?? false, monthlyLimitUsd: row?.monthly_limit_usd ?? AI_DEFAULT_MONTHLY_LIMIT };
}

// The first moment of this month in the wholesaler's time zone
const monthStart = sql<Date>`(date_trunc('month', now() at time zone (select time_zone from wholesalers where id = current_setting('app.wholesaler_id', true)::uuid)) at time zone (select time_zone from wholesalers where id = current_setting('app.wholesaler_id', true)::uuid))`;

async function spentThisMonth(trx: Trx): Promise<string> {
  const r = await trx
    .selectFrom('ai_usage')
    .select(sql<string>`coalesce(sum(cost_usd), 0)::text`.as('spent'))
    .where('created_at', '>=', monthStart)
    .executeTakeFirstOrThrow();
  return r.spent;
}

export async function getAiSettings(db: Db, wholesalerId: string): Promise<AiSettings> {
  const s = await withTenant(db, wholesalerId, readSettings);
  return { ...s, configured: aiConfig().apiKey !== null };
}

export async function updateAiSettings(
  db: Db,
  actor: { wholesalerId: string; userId: string },
  input: UpdateAiSettingsInput,
): Promise<AiSettings> {
  const after = await withTenant(db, actor.wholesalerId, async (trx) => {
    const before = await readSettings(trx);
    const next = {
      enabled: input.enabled ?? before.enabled,
      monthlyLimitUsd: input.monthlyLimitUsd ?? before.monthlyLimitUsd,
    };
    await trx
      .insertInto('ai_settings')
      .values({
        wholesaler_id: actor.wholesalerId,
        enabled: next.enabled,
        monthly_limit_usd: next.monthlyLimitUsd,
        updated_by: actor.userId,
      })
      .onConflict((oc) =>
        oc.column('wholesaler_id').doUpdateSet({
          enabled: next.enabled,
          monthly_limit_usd: next.monthlyLimitUsd,
          updated_by: actor.userId,
          updated_at: new Date(),
        }),
      )
      .execute();
    await logActivity(trx, actor, { action: 'ai_settings_changed', entityType: 'settings', details: { before, after: next } });
    return readSettings(trx);
  });
  return { ...after, configured: aiConfig().apiKey !== null };
}

// Whether an AI call may be made now, and if not, why. Does not throw.
export async function checkAi(scope: AiScope, _feature: AiFeature): Promise<{ allowed: true } | { allowed: false; reason: AiBlockReason }> {
  if (!aiConfig().apiKey) return { allowed: false, reason: 'not_configured' };
  return withTenant(scope.db, scope.wholesalerId, async (trx) => {
    const s = await readSettings(trx);
    if (!s.enabled) return { allowed: false as const, reason: 'off' as const };
    const spent = await spentThisMonth(trx);
    // numeric text compared as numbers in the database, so no rounding
    const reached = await sql<{ reached: boolean }>`select ${spent}::numeric >= ${s.monthlyLimitUsd}::numeric as reached`.execute(trx);
    if (reached.rows[0]?.reached) return { allowed: false as const, reason: 'limit_reached' as const };
    return { allowed: true as const };
  });
}

// The guard every AI call goes through: refuses when AI is off, the monthly limit is reached,
// or the server has no API key. A call already running may go a little over the limit;
// the next one is refused.
export async function assertAiAllowed(scope: AiScope, feature: AiFeature): Promise<void> {
  const r = await checkAi(scope, feature);
  if (!r.allowed) throw new AiNotAllowedError(r.reason);
}

// Logs one LLM request: who, which feature, tokens, cost, result. Never the content.
export async function recordAiUsage(
  scope: AiScope,
  entry: { feature: AiFeature; model: string; inputTokens: number; outputTokens: number; outcome: AiOutcome; items: number },
): Promise<void> {
  await withTenant(scope.db, scope.wholesalerId, (trx) =>
    trx
      .insertInto('ai_usage')
      .values({
        wholesaler_id: scope.wholesalerId,
        user_id: scope.userId,
        feature: entry.feature,
        model: entry.model,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        cost_usd: costOf(entry.model, entry.inputTokens, entry.outputTokens),
        outcome: entry.outcome,
        items: entry.items,
      })
      .execute(),
  );
}

// OWN-16: this month's use and cost per feature, and the latest requests
export async function aiUsageSummary(db: Db, wholesalerId: string): Promise<AiUsageSummary> {
  return withTenant(db, wholesalerId, async (trx) => {
    const settings = await readSettings(trx);
    const month = await sql<{ month: string }>`select to_char(${monthStart}, 'YYYY-MM') as month`.execute(trx);
    const features = await trx
      .selectFrom('ai_usage')
      .select([
        'feature',
        sql<string>`count(*)::text`.as('calls'),
        sql<string>`coalesce(sum(input_tokens), 0)::text`.as('input'),
        sql<string>`coalesce(sum(output_tokens), 0)::text`.as('output'),
        sql<string>`coalesce(sum(cost_usd), 0)::numeric(12,2)::text`.as('cost'),
      ])
      .where('created_at', '>=', monthStart)
      .groupBy('feature')
      .orderBy('feature')
      .execute();
    const recent = await trx
      .selectFrom('ai_usage as u')
      .leftJoin('employees as e', 'e.user_id', 'u.user_id')
      .leftJoin('customers as c', 'c.user_id', 'u.user_id')
      .select([
        'u.id',
        'u.feature',
        'u.model',
        'u.input_tokens',
        'u.output_tokens',
        'u.cost_usd',
        'u.outcome',
        'u.items',
        'u.created_at',
        sql<string | null>`coalesce(e.name, c.business_name)`.as('user_name'),
      ])
      .orderBy('u.created_at', 'desc')
      .limit(50)
      .execute();
    const spent = await spentThisMonth(trx);
    return {
      month: month.rows[0]!.month,
      limitUsd: settings.monthlyLimitUsd,
      spentUsd: (await sql<{ v: string }>`select ${spent}::numeric(12,2)::text as v`.execute(trx)).rows[0]!.v,
      features: features.map((f) => ({
        feature: f.feature,
        calls: Number(f.calls),
        inputTokens: Number(f.input),
        outputTokens: Number(f.output),
        costUsd: f.cost,
      })),
      recent: recent.map((r) => ({
        id: r.id,
        feature: r.feature,
        userName: r.user_name,
        model: r.model,
        inputTokens: r.input_tokens,
        outputTokens: r.output_tokens,
        costUsd: r.cost_usd,
        outcome: r.outcome,
        items: r.items,
        createdAt: r.created_at.toISOString(),
      })),
    };
  });
}
