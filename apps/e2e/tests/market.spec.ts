import { expect, loggedIn, test, texts } from './app';

// Old debts (C-112) and the pharmacist discount (C-113), on a phone, in Arabic

const phone = { viewport: { width: 390, height: 844 } };

test('the accountant writes an old debt, and records a payment on it', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'accountant', phone);
  const { oldDebt, app, billing } = texts.ar;
  await page.goto(`/ar/app/customers/${world.customerId}`);
  await page.getByRole('button', { name: oldDebt.add }).click();
  await page.getByLabel(oldDebt.amount).fill('5000');
  await page.getByRole('button', { name: app.save, exact: true }).last().click();
  await page.getByRole('link', { name: oldDebt.pay }).click();
  await expect(page.getByText(billing.oldDebt)).toBeVisible();
  await page.getByLabel(billing.payAmount).fill('2000');
  await page.getByRole('button', { name: billing.save, exact: true }).click();
  await expect(page.getByText('3000.00')).toBeVisible();
  // Empty again, so the same amount is not sent by mistake
  await expect(page.getByLabel(billing.payAmount)).toHaveValue('');
  await page.goto(`/ar/app/statement?customerId=${world.customerId}`);
  await expect(page.getByText(billing.oldDebt)).toBeVisible();
  expect(problems).toEqual([]);
});

test('a price by discount shows the result before saving, and the owner changes it later', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', phone);
  const { products, app } = texts.ar;
  await page.goto('/ar/app/products/new');
  await page.getByLabel(products.nameAr).fill('دواء');
  await page.getByLabel(products.nameEn).fill('Medicine');
  await page.getByRole('button', { name: products.byDiscount }).click();
  await page.getByLabel(products.publicPrice).fill('100');
  await page.getByLabel(products.pharmacistDiscount).fill('22');
  await expect(page.getByText('78.00')).toBeVisible();
  await page.getByRole('button', { name: app.save, exact: true }).click();
  await expect(page).toHaveURL(/products\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/22%/)).toBeVisible();

  // The public price went up: one number to change
  await page.getByRole('button', { name: app.edit, exact: true }).last().click();
  await page.getByLabel(products.publicPrice).fill('120');
  await expect(page.getByText('93.60')).toBeVisible();
  const form = page.locator('form').filter({ has: page.getByLabel(products.publicPrice) });
  await form.getByRole('button', { name: app.save, exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('93.60')).toBeVisible();
  expect(problems).toEqual([]);
});
