import { describe, expect, it } from 'vitest';
import type { ShortageItem, ShortageMatch, ShortageProduct } from '@cosmo/shared';
import { needsPerson, quantityFor, stateOf, toReview } from '@/lib/shortage-list';

const product = (over: object = {}) => ({ id: 'p1', nameAr: 'كونكور', nameEn: 'Concor', strength: '5 mg', inStock: true, ...over }) as unknown as ShortageProduct;
const match = (over: Partial<ShortageMatch> = {}): ShortageMatch => ({ text: 'concor', barcode: null, quantity: 3, status: 'found', via: 'name', product: product(), candidates: [], ...over });
const review = (rows: ShortageMatch[], items: ShortageItem[] | null = null) => toReview({ rows, unavailable: null, truncated: false }, items, null).rows;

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
