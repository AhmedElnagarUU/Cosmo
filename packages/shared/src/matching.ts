import { z } from 'zod';
import { normalizeSearch } from './search';

// Matching the names people write to products (docs/workflows/11-ai-assistance.md).
// Used by the shortage list (phase 11) and the supplier invoice (phase 12).

export const MATCH_MAX_ROWS = 200;
export const MATCH_MAX_CANDIDATES = 10;

export const matchRowSchema = z.object({
  text: z.string().trim().max(300),
  barcode: z.string().trim().max(64).nullable().default(null),
});
export type MatchRow = z.infer<typeof matchRowSchema>;

export interface MatchedProduct {
  id: string;
  nameAr: string;
  nameEn: string;
  productType: 'medicine' | 'cosmetic';
  strength: string | null;
  trackBatches: boolean;
  inStock: boolean;
}

export type MatchVia = 'barcode' | 'remembered' | 'name' | 'ai';

// found: one product is certain. choose: likely products, a person picks. not_found: nothing close.
// Stock is on the product itself, because only the shortage list cares about it.
export interface MatchResult {
  status: 'found' | 'choose' | 'not_found';
  via: MatchVia | null;
  product: MatchedProduct | null;
  candidates: MatchedProduct[];
}

// One spelling for a name: Arabic letters made the same, no punctuation, digits split from letters
export function comparableName(text: string): string {
  return normalizeSearch(text)
    .replace(/[^\p{L}\p{N}.%]+/gu, ' ')
    .replace(/(\p{L})(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .replace(/(^|\s)\.+|\.+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export type AiUnavailable = 'off' | 'not_configured' | 'over_limit' | 'failed';
