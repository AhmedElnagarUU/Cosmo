import { expect, loggedIn, test, texts, tooWide } from './app';

// A supplier invoice from start to paid (C-117), on a phone, in Arabic

const phone = { viewport: { width: 390, height: 844 } };

test('a new supplier, an invoice paid in part, then the rest', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', phone);
  const { receipts } = texts.ar;
  const product = `كريم الفاتورة ${Date.now()}`;
  await world.product(product, { stock: 0 });
  const supplier = `مورد ${Date.now()}`;

  await page.goto('/ar/app/receipts');
  await page.getByLabel(receipts.chooseSupplier).selectOption({ label: receipts.newSupplier });
  await page.getByLabel(receipts.supplierName).fill(supplier);
  await page.getByRole('button', { name: receipts.new, exact: true }).click();

  await page.getByRole('searchbox', { name: receipts.search }).fill(product);
  await page.getByRole('button', { name: product }).click();
  await page.getByLabel(receipts.quantity).fill('10');
  await page.getByLabel(receipts.cost).fill('10');
  await page.getByLabel(receipts.paidPart).check();
  await page.getByLabel(receipts.paidAmount).fill('40');
  expect(await tooWide(page)).toBe(0);
  await page.getByRole('button', { name: receipts.confirm, exact: true }).click();
  await expect(page.getByRole('button', { name: receipts.record })).toBeVisible();

  const row = page.getByRole('main').getByRole('link').filter({ hasText: supplier });
  await page.goto('/ar/app/receipts');
  await expect(row.getByText(receipts.partly_paid)).toBeVisible();
  await row.click();

  await page.getByRole('button', { name: receipts.record }).click();
  await expect(page.getByLabel(receipts.amount)).toHaveValue('60.00');
  await page.getByRole('button', { name: receipts.savePayment }).click();
  await expect(page.getByRole('button', { name: receipts.record })).toBeHidden();

  await page.goto('/ar/app/receipts');
  await expect(row.getByText(receipts.paid, { exact: true })).toBeVisible();
  expect(await tooWide(page)).toBe(0);
  expect(problems).toEqual([]);
});
