import { expect, fill, loggedIn, test, texts } from './app';

// Opening stock from Excel (C-116), on a phone, in Arabic

const phone = { viewport: { width: 390, height: 844 } };
const csv = (text: string) => ({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });

test('the stock manager downloads their products, fills the sheet, and adds the stock', async ({ browser, world }) => {
  const make = async (nameAr: string, trackBatches: boolean) =>
    (await world.as.owner.post('/api/v1/products', { productType: 'medicine', nameAr, nameEn: nameAr, sellingPrice: '10', trackBatches }).expect(201)).body.id as string;
  const [a, b] = [await make('رصيد أ', true), await make('رصيد ب', false)];
  const { page, problems } = await loggedIn(browser, world, 'stock_manager', phone);
  const { openingStock: t, productImport: i, expiry } = texts.ar;
  await page.goto('/ar/app/stock');
  await page.getByRole('link', { name: expiry.opening }).click();

  // The downloaded sheet can be read back. Nothing is filled yet, and the page says so.
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: t.download }).click()]);
  expect(file.suggestedFilename()).toBe('cosmo-opening-stock.xlsx');
  const input = page.getByLabel(t.step3);
  const path = test.info().outputPath('cosmo-opening-stock.xlsx');
  await file.saveAs(path);
  await input.setInputFiles(path);
  await expect(page.getByText(t.errNoQuantity)).toBeVisible();

  // A sheet of another program: the known columns are found, and a wrong row stops the saving
  await input.setInputFiles(csv('اسم الصنف,السعر,الرصيد,التشغيلة,الصلاحية\nرصيد أ,10,120,AB1,05/2030\nرصيد ب,10,2.5,,\nغير موجود بالمخزن,10,,,\n'));
  await expect(page.getByRole('heading', { name: fill(i.problemsTitle, { count: 1 }) })).toBeVisible();
  await expect(page.getByRole('button', { name: t.save })).toBeDisabled();

  await page.getByRole('button', { name: t.anotherFile }).click();
  await input.setInputFiles(csv('اسم الصنف,السعر,الرصيد,التشغيلة,الصلاحية\nرصيد أ,10,120,AB1,05/2030\nرصيد ب,10,25,,\n'));
  await expect(page.getByText('AB1')).toBeVisible();
  await page.getByRole('button', { name: t.save }).click();
  await expect(page.getByRole('status')).toContainText('145');
  for (const [id, n] of [[a, 120], [b, 25]] as const) expect((await world.as.owner.get(`/api/v1/products/${id}`).expect(200)).body.stock.onHand).toBe(n);
  expect(problems).toEqual([]);
});
