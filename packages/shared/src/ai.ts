import { z } from 'zod';
import { SHORTAGE_MAX_ROWS } from './shortage-list';

// AI assistance (docs/workflows/11-ai-assistance.md, C-95).
// The switch, the monthly limit, and the usage log are shared by every AI feature:
// the shortage list (sub-plan 11) and the supplier invoice (sub-plan 12).

// Every AI call names its feature. The usage log and the monthly totals are per feature.
export const AI_FEATURES = [
  'shortage_match', // the LLM picks one product among catalog candidates for a shortage list row
  'shortage_read', // the LLM reads the rows of a photo or pasted text of a shortage list
  'invoice_read', // sub-plan 12: the LLM reads a supplier invoice
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

// Why an AI call was not made
export const AI_BLOCK_REASONS = ['off', 'limit_reached', 'not_configured'] as const;
export type AiBlockReason = (typeof AI_BLOCK_REASONS)[number];

// The limit is in US dollars, because the LLM provider bills in dollars (O-11 sets the amount).
export const AI_DEFAULT_MONTHLY_LIMIT = '10.00';

export const updateAiSettingsSchema = z
  .object({
    enabled: z.boolean(),
    monthlyLimitUsd: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, 'invalid_money'),
  })
  .partial();
export type UpdateAiSettingsInput = z.infer<typeof updateAiSettingsSchema>;

export interface AiSettings {
  enabled: boolean;
  monthlyLimitUsd: string;
  // Whether the server has an API key. Without one, AI cannot run even when switched on.
  configured: boolean;
}

export interface AiUsageSummary {
  month: string; // "2026-12"
  limitUsd: string;
  spentUsd: string;
  features: Array<{ feature: AiFeature; calls: number; inputTokens: number; outputTokens: number; costUsd: string }>;
  recent: Array<{
    id: string;
    feature: AiFeature;
    userName: string | null;
    model: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: string;
    outcome: AiOutcome;
    items: number;
    createdAt: string;
  }>;
}

export const AI_OUTCOMES = ['ok', 'refused', 'invalid', 'failed'] as const;
export type AiOutcome = (typeof AI_OUTCOMES)[number];

// ---------------------------------------------------------------------------
// Shortage list, step 2 (sub-plan 11)

export const SHORTAGE_MAX_TEXT = 20_000; // characters of pasted text
export const SHORTAGE_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const SHORTAGE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// One row of a shortage list, in the shape the sheet upload of step 1 sends to
// POST /shortage-lists/match: the row number in the list, the name as written, the barcode
// ('' when none is written), and the quantity (null when the list does not say how many).
export interface ShortageListRow {
  row: number;
  name: string;
  barcode: string;
  quantity: number | null;
}

// POST /shortage-lists/read: a photo of a written list, or pasted text (C-93). The photo is not kept (C-96).
export const readShortageListSchema = z.union([
  z.object({
    text: z.string().trim().min(1).max(SHORTAGE_MAX_TEXT),
  }),
  z.object({
    image: z.object({
      mediaType: z.enum(SHORTAGE_IMAGE_TYPES),
      // base64 without the "data:" prefix
      data: z
        .string()
        .min(1)
        .max(Math.ceil((SHORTAGE_MAX_IMAGE_BYTES * 4) / 3) + 4, 'too_big')
        .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'invalid_image'),
    }),
  }),
]);
export type ReadShortageListInput = z.infer<typeof readShortageListSchema>;

export interface ReadShortageListResult {
  rows: ShortageListRow[];
  // More than SHORTAGE_MAX_ROWS (200, C-93) rows were found; only the first ones are returned
  truncated: boolean;
}
