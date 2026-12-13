// Settings for the LLM, read from environment variables (see apps/api/.env.example).
// The model is chosen by testing on real samples (A-32), so it is a setting, not code.

// US dollars per million tokens, from the provider's price list.
// Used to count the monthly cost (C-95). A model not listed here is counted at the
// highest listed price, so the limit is never under-counted.
export const AI_PRICES_PER_MILLION: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-opus-5-5': { input: 4, output: 20 },
};

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof EFFORTS)[number];

function effortFrom(v: string | undefined): AiEffort {
  return (EFFORTS as readonly string[]).includes(v ?? '') ? (v as AiEffort) : 'medium';
}

// Read on each use, so tests and a restarted server see the current environment
export function aiConfig() {
  return {
    // Never commit a real key. Without one, AI features report "not configured" and the app works without them.
    apiKey: process.env.ANTHROPIC_API_KEY || null,
    model: process.env.AI_MODEL || 'claude-sonnet-5-5',
    effort: effortFrom(process.env.AI_EFFORT),
    // A slow LLM must not hold a person's screen for long (C-95: the app works without it)
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 60_000,
  };
}

export function priceOf(model: string): { input: number; output: number } {
  const known = AI_PRICES_PER_MILLION[model];
  if (known) return known;
  const all = Object.values(AI_PRICES_PER_MILLION);
  return { input: Math.max(...all.map((p) => p.input)), output: Math.max(...all.map((p) => p.output)) };
}

// Cost in US dollars, as text with 6 decimals, to store in numeric(12,6)
export function costOf(model: string, inputTokens: number, outputTokens: number): string {
  const p = priceOf(model);
  // Work in millionths of a dollar so the sum is exact
  const micro = Math.ceil(inputTokens * p.input + outputTokens * p.output);
  return `${Math.floor(micro / 1_000_000)}.${String(micro % 1_000_000).padStart(6, '0')}`;
}
