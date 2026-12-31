import { describe, expect, it } from 'vitest';
import type { ShortageItem, ShortageMatch, ShortageProduct } from '@cosmo/shared';
import { appendReview, needsPerson, quantityFor, savedReview, stateOf, toReview } from '@/lib/shortage-list';

const product = (over: object = {}) => ({ id: 'p1', nameAr: 'كونكور', nameEn: 'Concor', strength: '5 mg', inStock: true, ...over }) as unknown as ShortageProduct;
const match = (over: Partial<ShortageMatch> = {}): ShortageMatch => ({ text: 'concor', barcode: null, quantity: 3, status: 'found', via: 'name', product: product(), candidates: [], ...over });
const review = (rows: ShortageMatch[], items: ShortageItem[] | null = null) => toReview({ rows, unavailable: null, truncated: false, heard: null }, items, null).rows;

describe('the review of a shortage list', () => {
  it('knows what each row still needs', () => {
    const states = (over: Partial<ShortageMatch>) => stateOf(review([match(over)])[0]!);
    expect(states({})).toBe('ready');
    expect(states({ quantity: null })).toBe('quantity');
    expect(states({ product: product({ inStock: false }) })).toBe('out');
    expect(states({ product: null, candidates: [product()] })).toBe('choose');
    expect(states({ product: null })).toBe('not_found');
    expect(stateOf({ ...review([match()])[0]!, skipped: true })).toBe('skipped');
  });

  it('shows first the rows that need a person, then sold out, then the guesses of the AI', () => {
    const rows = review([match(), match({ via: 'ai' }), match({ product: product({ inStock: false }) }), match({ quantity: null })]);
    expect(rows.map((r) => r.id)).toEqual([3, 2, 1, 0]);
    expect(rows.map(needsPerson)).toEqual([true, false, false, false]);
  });

  it('never takes the strength of a medicine as the quantity', () => {
    // "Concor 5": five boxes, or the 5 mg box? The person decides.
    expect(quantityFor({ quantity: 5, unsure: true }, product())).toBeNull();
    expect(quantityFor({ quantity: 5, unsure: false }, product())).toBe(5);
    expect(quantityFor({ quantity: 12, unsure: true }, product())).toBe(12);
  });
});

describe('saying more products', () => {
  const spoken = (heard: string, rows: ShortageMatch[]) => toReview({ rows, unavailable: null, truncated: false, heard }, null, { id: 'c1', name: 'A' });

  it('adds rows with their own ids, and leaves the edited ones alone', () => {
    const first = spoken('one', [match(), match({ quantity: null })]);
    first.rows[0] = { ...first.rows[0]!, quantity: 9, mustHave: true };
    const before = structuredClone(first.rows);
    const out = appendReview(first, spoken('two', [match({ quantity: 4 }), match({ quantity: null })]));
    expect(out.rows.slice(0, 2)).toEqual(before);
    expect(new Set(out.rows.map((r) => r.id)).size).toBe(4);
    expect(out.rows.slice(2).map((r) => [r.id, r.group])).toEqual([[3, 'check'], [2, 'found']]);
    expect(out).toMatchObject({ customerId: 'c1', customerName: 'A', heard: 'one\ntwo', truncated: false });
    // And once more
    expect(new Set(appendReview(out, spoken('three', [match()])).rows.map((r) => r.id)).size).toBe(5);
  });

  it('stops at 200 rows, keeps the first ones said, and says that some were left out', () => {
    const first = spoken('one', Array(198).fill(match()));
    // The third one needs a person, so it stands first on the screen
    const out = appendReview(first, spoken('two', [match({ text: 'a' }), match({ text: 'b' }), match({ text: 'c', quantity: null })]));
    expect(out.rows).toHaveLength(200);
    expect(out.rows.slice(198).map((r) => r.text)).toEqual(['a', 'b']);
    expect(out.truncated).toBe(true);
    expect(appendReview(out, spoken('three', [match()])).rows).toHaveLength(200);
  });

  it('opens a review saved before ordering by voice', () => {
    const { heard: _, ...old } = toReview({ rows: [match()], unavailable: null, truncated: false, heard: null }, null, null);
    expect(savedReview(JSON.stringify(old))).toMatchObject({ heard: null, rows: [{ text: 'concor' }] });
    for (const bad of [null, 'x', '{}', '{"rows":[]}']) expect(savedReview(bad)).toBeNull();
  });
});
