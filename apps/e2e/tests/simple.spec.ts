import { expect, loggedIn, test, texts } from './app';

// The short product form (C-66) and the short settings page (C-40), on a phone.

const phone = { viewport: { width: 390, height: 844 } };

test('a product needs only two names and a price, and one can follow the other', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'stock_manager', phone);
  const t = texts.ar.products;
  await page.goto('/ar/app/products/new');
  const more = page.getByLabel(t.barcode);
  await expect(more).toBeHidden();

  // A missing field says so next to it, and the page goes to it
  await page.getByLabel(t.nameAr).fill('منتج بسيط');
  await page.getByRole('button', { name: texts.ar.app.save, exact: true }).click();
  await expect(page.getByText(texts.ar.errors.required)).toHaveCount(2);
  await expect(page.getByLabel(t.nameEn)).toBeFocused();
  await page.getByLabel(t.nameEn).fill('Simple product');
  await expect(page.getByText(texts.ar.errors.required)).toHaveCount(1);
  await page.getByLabel(t.sellingPrice).fill('10');
  await page.getByRole('button', { name: t.cosmetic }).click();
  await page.getByRole('button', { name: t.saveAndAdd }).click();

  // An empty form for the next one, with the same type
  await expect(page.getByRole('status')).toContainText('منتج بسيط');
  await expect(page.getByLabel(t.nameAr)).toHaveValue('');
  await expect(page.getByLabel(t.nameAr)).toBeFocused();
  await expect(page.getByRole('button', { name: t.cosmetic })).toHaveAttribute('aria-pressed', 'true');

  // The product page says what is not known, and shows no empty lines
  await page.getByRole('link', { name: 'منتج بسيط' }).click();
  await expect(page).toHaveURL(/products\/[0-9a-f-]{36}$/);
  await expect(page.getByText(t.notKnown)).toBeVisible();
  await expect(page.locator('dt', { hasText: t.brand })).toHaveCount(0);

  // The backend refuses a value inside "More details": the form opens it
  await page.goto('/ar/app/products/new');
  await expect(page.getByRole('button', { name: t.cosmetic })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel(t.nameAr).fill('آخر');
  await page.getByLabel(t.nameEn).fill('Another');
  await page.getByLabel(t.sellingPrice).fill('10');
  await page.getByText(t.moreDetails).click();
  await more.fill('12 34');
  await page.getByText(t.moreDetails).click();
  await expect(more).toBeHidden();
  expect(problems).toEqual([]);
  await page.getByRole('button', { name: texts.ar.app.save, exact: true }).click();
  await expect(more).toBeFocused();
});

test('the owner changes the three settings', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', { ...phone, locale: 'en' });
  const t = texts.en.settings;
  const days = texts.en.days;
  const saved = page.getByRole('status');
  await page.goto('/en/app/settings');
  const line = (name: string) => page.locator('button[aria-expanded]', { hasText: name });
  const save = page.getByRole('button', { name: texts.en.app.save, exact: true });

  await line(t.workingHours).click();
  for (const d of Object.values(days)) {
    const chip = page.getByRole('button', { name: d });
    if ((await chip.getAttribute('aria-pressed')) === 'false') await chip.click();
  }
  await page.getByRole('button', { name: days[5] }).click(); // closed on Friday
  await page.getByLabel(t.from).fill('08:30');
  await page.getByLabel(t.to).fill('18:00');
  await page.getByRole('button', { name: t.differentDay }).click();
  await page.locator('button.chip:not([aria-pressed])', { hasText: days[4] }).click();
  await page.getByLabel(t.to).nth(1).fill('14:00');
  await save.click();
  await expect(saved).toBeVisible();
  await expect(line(t.workingHours)).toContainText('Saturday to Wednesday · 08:30 – 18:00');
  await expect(line(t.workingHours)).toContainText('Thursday · 08:30 – 14:00');

  await line(t.closedDays).click();
  await page.locator('button:not([aria-expanded])', { hasText: t.closedToday }).click();
  await expect(line(t.closedDays)).toContainText(t.closedToday);
  await page.getByRole('button', { name: t.remove }).click();
  await expect(line(t.closedDays)).toContainText(t.noClosedDays);

  await line(t.minimumOrder).click();
  await save.click();
  await expect(page.getByText(texts.en.errors.required)).toBeVisible();
  await page.getByLabel(t.minimumAmount).fill('500');
  await save.click();
  await expect(line(t.minimumOrder)).toContainText('500.00');
  await page.getByRole('button', { name: t.switchOff }).click();
  await expect(line(t.minimumOrder)).toContainText(t.minimumOff);
  expect(problems).toEqual([]);
});
