import Anthropic from '@anthropic-ai/sdk';
import type { AiFeature, AiOutcome } from '@cosmo/shared';
import { aiConfig } from './ai.config';
import { assertAiAllowed, recordAiUsage, type AiScope } from './ai.service';

// The only place that sends requests to the LLM.
// Every request: guard (switch, limit, key) -> one call with a JSON schema for the answer -> usage log.
// The answer is always checked again by the caller's code (C-95: AI suggests, code checks).

let client: { key: string; anthropic: Anthropic } | null = null;

function anthropic(apiKey: string): Anthropic {
  if (!client || client.key !== apiKey) {
    client = { key: apiKey, anthropic: new Anthropic({ apiKey, maxRetries: 1 }) };
  }
  return client.anthropic;
}

export interface LlmJsonRequest<T> {
  feature: AiFeature;
  system: string;
  content: Anthropic.ContentBlockParam[];
  // JSON schema of the answer (structured outputs). Every object needs additionalProperties: false.
  schema: Record<string, unknown>;
  // Checks the parsed JSON again in our code. Returns null when it does not fit.
  parse: (value: unknown) => T | null;
  // Rows sent, for the usage log. countItems counts rows in the answer instead (rows read).
  items: number;
  countItems?: (data: T) => number;
  maxTokens?: number;
}

export type LlmJsonResult<T> = { ok: true; data: T } | { ok: false; outcome: Exclude<AiOutcome, 'ok'> };

// Throws AiNotAllowedError when AI may not be used. Any other problem (the LLM refused,
// gave an answer that does not fit, or could not be reached) is returned, not thrown,
// so every feature can carry on without AI (C-95).
export async function askLlmForJson<T>(scope: AiScope, req: LlmJsonRequest<T>): Promise<LlmJsonResult<T>> {
  await assertAiAllowed(scope, req.feature);
  const cfg = aiConfig();
  const usage = { model: cfg.model, inputTokens: 0, outputTokens: 0 };
  let result: LlmJsonResult<T>;
  try {
    const response = await anthropic(cfg.apiKey!).messages.create(
      {
        model: cfg.model,
        max_tokens: req.maxTokens ?? 16000,
        system: req.system,
        messages: [{ role: 'user', content: req.content }],
        output_config: { effort: cfg.effort, format: { type: 'json_schema', schema: req.schema } },
      },
      { timeout: cfg.timeoutMs },
    );
    usage.model = response.model || cfg.model;
    usage.inputTokens =
      response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);
    usage.outputTokens = response.usage.output_tokens;
    if (response.stop_reason === 'refusal') {
      result = { ok: false, outcome: 'refused' };
    } else if (response.stop_reason !== 'end_turn') {
      // max_tokens and the like: the JSON may be cut off
      result = { ok: false, outcome: 'invalid' };
    } else {
      const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
      let data: T | null = null;
      try {
        data = req.parse(JSON.parse(text));
      } catch {
        data = null;
      }
      result = data === null ? { ok: false, outcome: 'invalid' } : { ok: true, data };
    }
  } catch (e) {
    if (!(e instanceof Anthropic.APIError)) throw e;
    // Down, slow, rate limited, or a bad request: the feature carries on without AI
    result = { ok: false, outcome: 'failed' };
  }
  await recordAiUsage(scope, {
    feature: req.feature,
    model: usage.model,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    outcome: result.ok ? 'ok' : result.outcome,
    items: result.ok && req.countItems ? req.countItems(result.data) : req.items,
  });
  return result;
}
