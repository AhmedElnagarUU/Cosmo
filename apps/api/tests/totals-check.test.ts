import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { brokenRules, msUntilNight, runTotalsCheck } from '../src/jobs/totals-check';
import { setup } from './helpers';
import { newWorld } from './world';

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});

// The rules themselves are tested by books.test.ts, on a long day of random work
describe('the nightly totals check (C-88)', () => {
  it('finds a wrong total, and the alert says nothing about the business', async () => {
    const [good, bad] = [await newWorld(ownerDb, app), await newWorld(ownerDb, app)];
    const product = await bad.product('Secret name');
    expect(await brokenRules(db, bad.wholesalerId)).toEqual({});
    await bad.inDb((trx) => sql`update product_stock set on_hand_sellable = on_hand_sellable + 1 where product_id = ${product}`.execute(trx));
    expect(Object.keys(await brokenRules(db, bad.wholesalerId))).toEqual(['the stock of a product is the sum of its batches']);
    expect(await brokenRules(db, good.wholesalerId)).toEqual({});

    const alerts: string[] = [];
    expect(await runTotalsCheck(db, async (text) => void alerts.push(text))).toBeGreaterThan(0);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.join()).not.toMatch(new RegExp(`Secret|${bad.loginCode}|${product}`));
    await bad.inDb((trx) => sql`update product_stock set on_hand_sellable = on_hand_sellable - 1 where product_id = ${product}`.execute(trx));
  });

  it('waits for the next night', () => {
    const hours = (at: string) => msUntilNight(new Date(at)) / 3_600_000;
    expect(hours('2027-01-10T00:30:00Z')).toBe(1);
    expect(hours('2027-01-10T01:30:00Z')).toBe(24);
    expect(hours('2027-01-10T12:30:00Z')).toBe(13);
  });
});
