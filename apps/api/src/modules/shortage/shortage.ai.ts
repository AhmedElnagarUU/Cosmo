import type { ShortageMatchResult, ShortageProduct, ShortageRowResult } from '@cosmo/shared';
import type { AiScope } from '../ai/ai.service';
import { matchRowsWithLlm } from '../ai/shortage-matcher';
import { countRows } from './shortage.service';

// Sub-plan 11, step 2: after barcode, remembered names, and catalog search, the LLM chooses
// among the catalog candidates for the rows still "choose one" or "not found" (C-93).
// Runs after the database transaction of step 1 is closed, so a slow LLM holds no locks.
// matchRowsWithLlm goes through assertAiAllowed; when AI is off, at its limit, or not set up,
// the step 1 result is returned unchanged with the reason (C-95).

const SHOWN = 3;

const candidateOf = (p: ShortageProduct) => ({
  productId: p.id,
  // Names and pack only: never a price, stock quantity, or anything about the customer (C-95)
  name: p.nameAr === p.nameEn ? p.nameAr : `${p.nameAr} / ${p.nameEn}`,
  details: p.packSize,
});

export async function improveWithLlm(
  result: ShortageMatchResult,
  pools: ShortageProduct[][],
  scope: AiScope,
): Promise<ShortageMatchResult> {
  const open = result.rows
    .map((r, i) => ({ r, i, pool: pools[i] ?? [] }))
    .filter((x) => (x.r.status === 'choose' || x.r.status === 'not_found') && x.r.name.trim() !== '' && x.pool.length > 0);
  if (!open.length) return { ...result, ai: { used: false, reason: null } };

  const llm = await matchRowsWithLlm(
    open.map((x) => ({ text: x.r.name })),
    open.map((x) => x.pool.map(candidateOf)),
    scope,
  );

  const rows: ShortageRowResult[] = [...result.rows];
  open.forEach((x, k) => {
    const m = llm.matches[k]!;
    // matchRowsWithLlm only returns ids from the candidates; checked again here against this row's pool
    const product = m.productId ? x.pool.find((p) => p.id === m.productId) : undefined;
    if (!product) return;
    if (m.confidence === 'sure') {
      rows[x.i] = { ...x.r, status: product.inStock ? 'found' : 'out_of_stock', matchedBy: 'ai', product, candidates: [] };
    } else {
      // Not sure: the person chooses, with the LLM's pick first
      const candidates = [product, ...x.r.candidates.filter((c) => c.id !== product.id)].slice(0, SHOWN);
      rows[x.i] = { ...x.r, status: 'choose', candidates };
    }
  });
  return { rows, counts: countRows(rows), ai: { used: llm.calls > 0, reason: llm.skipped } };
}
