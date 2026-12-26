import { createPlatformAdmin } from '../../api/src/modules/platform/platform.auth';
import { codeForStep } from '../../api/src/modules/platform/totp';
import type { Db } from '../../api/src/core/db';
import { expect, fill, loggedIn, PASSWORD, test, texts, tooWide, uniqueCode, watch, type Page } from './app';

const t = texts.ar.platform;

// The six numbers an authenticator app shows for this secret
function codeOf(secret: string) {
  const bits = [...secret.replace(/\s/g, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  return codeForStep(bytes, Math.floor(Date.now() / 30_000));
}

// A new platform admin, logged in with an own password
async function openPanel(page: Page, ownerDb: Db, name: string) {
  const key = Buffer.from(process.env.PLATFORM_KEY!, 'base64');
  const admin = await createPlatformAdmin(ownerDb, key, { email: `${name}@example.com`, name: 'Admin' });
  await page.goto('/ar/platform/login');
  await page.getByLabel(t.email).fill(admin.email);
  await page.getByLabel(t.password).fill(admin.temporaryPassword);
  await page.getByLabel(t.code).fill(codeOf(admin.secret));
  await page.getByRole('button', { name: t.login }).click();
  await expect(page).toHaveURL(/change-password|platform/);
  await expect(page).not.toHaveURL(/login/);

  // The first login asks for an own password
  const p = texts.ar.changePassword;
  await page.getByLabel(p.current).fill(admin.temporaryPassword);
  await page.getByLabel(p.new).first().fill(PASSWORD);
  await page.getByLabel(p.repeat).fill(PASSWORD);
  await page.getByRole('button', { name: p.submit }).click();
  await expect(page.getByLabel(p.repeat)).toBeHidden();
}

test('the platform admin logs in, adds a wholesaler, and stops it', async ({ page, browser, ownerDb }) => {
  const code = uniqueCode();
  const problems = watch(page);
  await openPanel(page, ownerDb, code);

  await page.goto('/ar/platform/new');
  await page.getByLabel(t.name).fill('شركة النور');
  await page.getByLabel(t.loginCode).fill(code);
  await page.getByLabel(t.ownerName).fill('أحمد');
  await page.getByLabel(t.ownerPhone).fill('01012345678');
  await page.getByRole('button', { name: t.create }).click();
  await expect(page.getByText(fill(t.created, { name: 'شركة النور' }))).toBeVisible();

  await page.getByRole('link', { name: t.open }).click();
  await page.getByRole('button', { name: t.stop }).click();
  await page.getByRole('button', { name: t.stopConfirm }).click();
  await expect(page.getByText(t.nowStopped)).toBeVisible();
  expect(problems.filter((x) => !x.includes('/me'))).toEqual([]);

  // The people of a stopped wholesaler cannot log in
  const other = await (await browser.newContext()).newPage();
  await other.goto(`/ar/login/${code}`);
  await other.getByLabel(texts.ar.login.phone).fill('01012345678');
  await other.getByLabel(texts.ar.login.password).fill('any-password');
  await other.getByRole('button', { name: texts.ar.login.submit }).click();
  await expect(other.getByRole('alert').filter({ hasText: 'هذا المخزن غير متاح حاليًا' })).toBeVisible();
});

// The smallest PNG that opens
const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};
const photoOpens = (page: Page, alt: string) =>
  expect.poll(() => page.getByRole('img', { name: alt }).first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

test('a suggestion with a photo becomes a product that the pharmacy sees', async ({ page, browser, ownerDb, world }) => {
  const mark = uniqueCode();
  const names = { ar: `كريم ${mark}`, en: `Cream ${mark}` };
  const problems = watch(page);
  await openPanel(page, ownerDb, mark);

  await page.goto('/ar/platform/suggestions');
  await page.getByRole('button', { name: t.addSuggestion }).click();
  await page.getByLabel(t.nameAr).fill(names.ar);
  await page.getByLabel(t.nameEn).fill(names.en);
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.getByRole('button', { name: t.save }).click();
  await expect(page.getByText(t.suggestionAdded)).toBeVisible();
  await photoOpens(page, names.ar);

  // The stock manager starts a product from it. Everything else is their own.
  const keeper = await loggedIn(browser, world, 'stock_manager');
  const k = keeper.page;
  const p = texts.ar.products;
  await k.goto('/ar/app/products/new');
  await k.getByPlaceholder(texts.ar.suggestion.search).fill(mark);
  await k.getByRole('button', { name: names.ar }).click();
  await expect(k.getByLabel(p.nameAr)).toHaveValue(names.ar);
  await expect(k.getByLabel(p.nameEn)).toHaveValue(names.en);
  await expect(k.getByLabel(p.barcode)).toHaveValue('');
  await k.getByRole('button', { name: p.cosmetic }).or(k.getByLabel(p.cosmetic, { exact: true })).first().click();
  await k.getByLabel(p.brand).selectOption({ index: 1 });
  await k.getByLabel(p.category).selectOption({ index: 1 });
  await k.getByLabel(p.unit).fill('علبة');
  await k.getByLabel(p.packSize).fill('1');
  await k.getByLabel(p.costPrice).fill('7');
  await k.getByLabel(p.sellingPrice).fill('43.21');
  await k.getByRole('button', { name: texts.ar.app.save }).click();
  await expect(k).toHaveURL(/products\/[0-9a-f-]{36}$/);
  await photoOpens(k, names.ar);

  const pharmacy = await loggedIn(browser, world, 'customer');
  await pharmacy.page.goto(`/ar/app/catalog?q=${mark}`);
  await pharmacy.page.getByRole('searchbox').first().fill(mark);
  await expect(pharmacy.page.getByText(names.ar).first()).toBeVisible();
  await photoOpens(pharmacy.page, names.ar);

  // The panel shows the product and the pharmacy, without the price, on the smallest phone too
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['', '/suggestions', '/products', '/pharmacies', '/activity', '/profile', '/new', `/wholesalers/${world.wholesalerId}`]) {
    await page.goto(`/ar/platform${path}`, { waitUntil: 'networkidle' });
    expect(await tooWide(page), path).toBe(0);
  }
  await page.goto(`/ar/platform/products?wholesalerId=${world.wholesalerId}`);
  await page.getByRole('searchbox').fill(mark);
  await expect(page.getByText(names.ar).first()).toBeVisible();
  await expect(page.getByText('43.21')).toHaveCount(0);
  await page.goto(`/ar/platform/pharmacies?wholesalerId=${world.wholesalerId}`);
  await expect(page.getByText('First pharmacy')).toBeVisible();

  expect([...problems.filter((x) => !x.includes('/me')), ...keeper.problems, ...pharmacy.problems]).toEqual([]);
});
