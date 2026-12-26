import { readdirSync } from 'node:fs';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVERYONE, type Who } from '../../api/tests/world';
import { expect, loggedIn, test, tooWide } from './app';

// Opens every page of the app. A page must open without an error or a refused request,
// and must fit the smallest phone. A new page is found here by itself.

const folder = fileURLToPath(new URL('../../web/app/[locale]/app', import.meta.url));
const PAGES = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .filter((f) => /(^|[\\/])page\.tsx$/.test(f))
  .map((f) => ('/' + f.split(sep).slice(0, -1).join('/')).replace(/\/$/, ''))
  .sort();

// Where the test finds a real id for the pages of one document. The second list is used when the first is empty:
// opening the preparation page starts the preparation, so the next time that order is no longer "accepted".
const ID_FROM: Record<string, string | [string, string]> = {
  '/customers/[id]': '/customers',
  '/employees/[id]': '/employees',
  '/invoices/[id]': '/invoices',
  '/orders/[id]': '/orders',
  '/orders/[id]/prepare': ['/orders?status=accepted', '/orders?status=preparing'],
  '/products/[id]': '/products',
  '/receipts/[id]': '/receipts',
  '/returns/[id]': '/returns',
  '/supplier-returns/[id]': '/supplier-returns',
  '/suppliers/[id]': '/suppliers',
  '/trips/[id]': '/trips',
};
// Pages that need something in their address to show everything
const EXTRA: Record<string, string> = { '/returns/new': '/orders?status=delivered' };
// Pages about the customer's own account
const CUSTOMER_ONLY = ['/catalog', '/profile', '/statement'];

test('every page of one document is known to this test', () => {
  expect(PAGES.length).toBeGreaterThan(30);
  expect(PAGES.filter((p) => p.includes('[') && !ID_FROM[p])).toEqual([]);
});

const SCREENS = [
  ['ar', { width: 320, height: 640 }],
  ['en', { width: 412, height: 839 }],
  ['ar', { width: 1280, height: 800 }],
] as const;

for (const [locale, viewport] of SCREENS) {
  test(`the owner opens every page: ${locale}, ${viewport.width} px wide`, async ({ browser, busy }) => {
    test.setTimeout(180_000);
    const { page, problems } = await loggedIn(browser, busy, 'owner', { viewport });
    const firstId = async (lists: string | string[]) => {
      for (const list of [lists].flat()) {
        const { items } = (await busy.as.owner.get('/api/v1' + list).expect(200)).body;
        if (items.length) return items[0].id as string;
      }
      throw new Error(`Nothing in ${String(lists)}`);
    };
    for (const path of PAGES.filter((p) => !CUSTOMER_ONLY.includes(p) && p !== '/my-trips')) {
      const addresses = [ID_FROM[path] ? path.replace('[id]', await firstId(ID_FROM[path])) : path];
      if (EXTRA[path]) addresses.push(`${path}?orderId=${await firstId(EXTRA[path])}`);
      for (const address of addresses) {
        await page.goto(`/${locale}/app${address}`, { waitUntil: 'networkidle' });
        if (!(await page.locator('main').isVisible())) problems.push(`${path}: the page did not open`);
        const wide = await tooWide(page);
        if (wide) problems.push(`${path}: ${wide} px too wide`);
      }
    }
    expect(problems).toEqual([]);
  });
}

// Everyone else opens what their own menu offers, so a menu never leads to a refused page
for (const who of EVERYONE.filter((x): x is Exclude<Who, 'owner'> => x !== 'owner')) {
  test(`${who} opens every page of their menu`, async ({ browser, busy }) => {
    const { page, problems } = await loggedIn(browser, busy, who, { viewport: { width: 1280, height: 800 } });
    await page.goto('/ar/app', { waitUntil: 'networkidle' });
    const links = await page.locator('nav a[href*="/app"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')!))]);
    expect(links.length).toBeGreaterThan(2);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const href of links) {
      await page.goto(href, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      const wide = await tooWide(page);
      if (wide) problems.push(`${href}: ${wide} px too wide`);
    }
    expect(problems).toEqual([]);
  });
}
