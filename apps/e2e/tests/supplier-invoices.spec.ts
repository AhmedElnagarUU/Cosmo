import { expect, fill, loggedIn, test, texts, tooWide } from './app';
import { steps } from '../../api/tests/world';

// A supplier invoice from start to paid (C-117), on a phone, in Arabic

const phone = { viewport: { width: 390, height: 844 } };

test('a new supplier, an invoice paid in part, then the rest', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', phone);
  const { receipts } = texts.ar;
  const product = `كريم الفاتورة ${Date.now()}`;
  await world.product(product, { stock: 0 });
  const supplier = `مورد ${Date.now()}`;

  await page.goto('/ar/app/receipts');
  // What was written in the search becomes the name of the new supplier
  await page.getByLabel(receipts.chooseSupplier).fill(supplier);
  await page.getByRole('button', { name: receipts.newSupplier }).click();
  await expect(page.getByLabel(receipts.supplierName)).toHaveValue(supplier);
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

test('a medicine is bought by its discount, a cosmetic by its cost (C-120)', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', phone);
  const { receipts } = texts.ar;
  const now = Date.now();
  const medicine = `دواء الخصم ${now}`;
  const cosmetic = `كريم التكلفة ${now}`;
  await world.owner.post('/api/v1/products', { productType: 'medicine', nameAr: medicine, nameEn: medicine, sellingPrice: '80', trackBatches: false, medicine: { publicPrice: '100' } }).expect(201);
  await world.product(cosmetic, { stock: 0 });
  const supplierId = (await world.owner.post('/api/v1/suppliers', { name: `S ${now}` }).expect(201)).body.id;
  const id = (await world.owner.post('/api/v1/receipts', { supplierId }).expect(201)).body.id;

  await page.goto(`/ar/app/receipts/${id}`);
  const pick = async (name: string) => {
    await page.getByRole('searchbox', { name: receipts.search }).fill(name);
    await page.getByRole('button', { name }).click();
  };
  await pick(cosmetic);
  await expect(page.getByLabel(receipts.supplierDiscount)).toHaveCount(0);
  await page.getByLabel(receipts.quantity).fill('1');
  await page.getByLabel(receipts.cost).fill('10');

  await pick(medicine);
  await expect(page.getByLabel(receipts.publicPrice)).toHaveValue('100.00');
  await page.getByLabel(receipts.quantity).last().fill('2');
  const save = page.getByRole('button', { name: receipts.confirm, exact: true });
  await expect(save).toBeDisabled();
  await page.getByLabel(receipts.supplierDiscount).fill('25');
  await expect(page.getByText('160.00')).toBeVisible();
  expect(await tooWide(page)).toBe(0);
  await save.click();
  await expect(page.getByRole('button', { name: receipts.record })).toBeVisible();
  await expect(page.getByLabel(receipts.supplierDiscount)).toHaveValue('25');
  expect(problems).toEqual([]);
});

test('a scanner adds products to the invoice, and ticks them in an order (STK-09)', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'owner', phone);
  const { receipts, scan, prepare } = texts.ar;
  const now = Date.now();
  const [code, otherCode] = [`62${now}`, `63${now}`];
  const name = `منتج الماسح ${now}`;
  const id = await world.product(name, { stock: 10, barcode: code });
  const otherName = `منتج آخر ${now}`;
  await world.product(otherName, { stock: 10, barcode: otherCode });
  const supplier = `شركة البحث ${now}`;
  await world.owner.post('/api/v1/suppliers', { name: supplier }).expect(201);
  // A scanner types the code and presses Enter
  const scanIn = async (box: ReturnType<typeof page.getByRole>, text: string) => {
    await box.fill(text);
    await box.press('Enter');
  };

  await page.goto('/ar/app/receipts');
  await page.getByLabel(receipts.chooseSupplier).fill(`شركه البحث ${now}`);
  await page.getByRole('button', { name: supplier, exact: true }).click();
  await page.getByRole('button', { name: receipts.new, exact: true }).click();
  const search = page.getByRole('searchbox', { name: receipts.search });
  await scanIn(search, '9999999999');
  await expect(page.getByText(fill(scan.notFound, { code: '9999999999' }))).toBeVisible();
  // Each scan is one piece, on one line
  await scanIn(search, code);
  await expect(page.getByText(fill(receipts.scanned, { n: 1 }))).toBeVisible();
  await scanIn(search, code);
  await expect(page.getByText(fill(receipts.scanned, { n: 2 }))).toBeVisible();
  await expect(page.getByLabel(receipts.quantity)).toHaveCount(1);
  await expect(page.getByLabel(receipts.quantity)).toHaveValue('2');
  expect(await tooWide(page)).toBe(0);

  const order = await steps(world).order(id, 2);
  await world.owner.post(`/api/v1/orders/${order.id}/accept`, { prepare: true }).expect(200);
  await page.goto(`/ar/app/orders/${order.id}/prepare`);
  const box = page.getByRole('textbox', { name: scan.label });
  const done = (n: number) => expect(page.getByText(fill(prepare.ticked, { n, all: 1 }), { exact: true }).first()).toBeVisible();
  // A wrong product is named, not only its number
  await scanIn(box, otherCode);
  await expect(page.getByRole('alert').getByText(otherName)).toBeVisible();
  await expect(page.getByText(scan.notInOrder)).toBeVisible();
  await scanIn(box, code);
  await expect(page.getByRole('status').getByText(fill(scan.count, { n: 1, need: 2 }))).toBeVisible();
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await scanIn(box, code);
  await expect(page.getByText(fill(scan.complete, { n: 2, need: 2 }))).toBeVisible();
  await expect(page.getByRole('checkbox')).toBeChecked();
  await done(1);
  await scanIn(box, code);
  await expect(page.getByText(fill(scan.tooMany, { n: 2 }))).toBeVisible();
  // The count is still there after a refresh, and taking the tick away starts again
  await page.reload();
  await expect(page.getByRole('checkbox')).toBeChecked();
  await page.getByRole('checkbox').uncheck();
  await done(0);
  expect(await tooWide(page)).toBe(0);
  expect(problems).toEqual([]);
});
