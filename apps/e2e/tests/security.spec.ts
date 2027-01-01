import { readFileSync } from 'node:fs';
import { expect, loggedIn, test, texts } from './app';

// The rules the browser gets with every page (docs/technical/04-security.md, section 4).
// pages.spec.ts opens every page, so it also fails when a page breaks one of these rules.

test('every page tells the browser what it may load, and cannot be put inside another website', async ({ request }) => {
  for (const path of ['/ar', '/en/login/some-code', '/ar/platform/login']) {
    const h = (await request.get(path)).headers();
    expect(h['content-security-policy'], path).toContain("script-src 'self'");
    expect(h['content-security-policy'], path).toContain("frame-ancestors 'none'");
    expect(h['x-frame-options'], path).toBe('DENY');
    expect(h['x-content-type-options'], path).toBe('nosniff');
    expect(h['strict-transport-security'], path).toContain('max-age=');
  }
});

test('an Excel file is still written and read under these rules', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner');
  await page.goto('/en/app/products/import', { waitUntil: 'networkidle' });
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: texts.en.productImport.downloadTemplate }).click();
  const file = await (await waiting).path();
  await page.locator('input[type=file]').setInputFiles({ name: 'template.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: readFileSync(file) });
  await expect(page.getByText('template.xlsx')).toBeVisible();
  expect(problems).toEqual([]);
});
