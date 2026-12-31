import { randomUUID } from 'node:crypto';
import { employee, expect, loggedIn, test, texts } from './app';

const { home, orderStatus, orders } = texts.en;

// What one item looks like in each list
const ITEM: Record<string, string> = {
  '/app/orders': 'a[href*="/app/orders/"]',
  '/app/invoices': 'a[href*="/app/invoices/"]',
  '/app/goods-back': '.card',
  '/app/receipts': 'a[href*="/app/receipts/"]',
  '/app/resets': 'a .card',
  '/app/payments': '.card',
  '/app/returns': 'a[href*="/app/returns/"]',
  '/app/stock': 'li',
  '/app/products': 'a.row',
};

test('every line of the home page opens a list with the same number (HOME-01)', async ({ browser, busy }) => {
  const { page, problems } = await loggedIn(browser, busy, 'owner');
  await page.goto('/en/app');
  const main = page.getByRole('main');
  const lines = main.getByRole('listitem').getByRole('link');
  await expect(main.getByRole('heading', { name: home.doNow })).toBeVisible();
  expect(await lines.count()).toBeLessThanOrEqual(6);
  const showAll = main.getByRole('button', { name: /^Show all/ });
  if (await showAll.isVisible()) await showAll.click();

  const found = await lines.evaluateAll((all) => all.map((a) => ({ href: a.getAttribute('href')!, n: Number(a.textContent!.match(/\d+/)![0]) })));
  expect(found.length).toBeGreaterThan(3);
  for (const { href, n } of found) {
    await page.goto(href);
    const [path, query] = href.replace('/en', '').split('?') as [string, string?];
    const item = path === '/app/delivery' ? (query === 'tab=ready' ? 'input[type=checkbox]' : 'a[href*="/app/trips/"]') : ITEM[path];
    await expect(main.locator(item!), href).toHaveCount(n);
  }
  // Two amounts, only for the owner
  await page.goto('/en/app');
  await expect(main.getByText(home.salesToday)).toBeVisible();
  expect(problems).toEqual([]);
});

test('without work, the home page says so, and shows no zeros (HOME-01)', async ({ browser, world }) => {
  const driver = await employee(world, `Driver ${randomUUID().slice(0, 4)}`, ['my_deliveries', 'activity']);
  const { page, problems } = await loggedIn(browser, world, driver);
  await page.goto('/en/app');
  await expect(page.getByRole('heading', { name: home.allDone })).toBeVisible();
  await expect(page.getByText(home.salesToday)).toBeHidden();
  expect(problems).toEqual([]);
});

test('a chosen list stays in the address, so "back" returns to it', async ({ browser, busy }) => {
  const { page } = await loggedIn(browser, busy, 'owner');
  await page.goto('/en/app/orders');
  await page.getByRole('button', { name: orders.tabAll, exact: true }).click();
  await expect(page).toHaveURL(/tab=all$/);
  await page.locator('main a[href*="/app/orders/"]').first().click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);
  await page.goBack();
  await expect(page.getByRole('button', { name: orders.tabAll, exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('on a phone, the chosen list is inside the screen', async ({ browser, busy }) => {
  const { page, problems } = await loggedIn(browser, busy, 'owner', { viewport: { width: 360, height: 740 } });
  await page.goto('/ar/app/orders?tab=all');
  await expect(page.getByRole('button', { name: texts.ar.orders.tabAll, exact: true })).toBeInViewport({ ratio: 1 });
  expect(problems).toEqual([]);
});

test('a pharmacy sees where its order is, and what it owes (CUS-18)', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'customer');
  const main = page.getByRole('main');
  const running = (await world.as.customer.get('/api/v1/orders?status=placed,accepted').expect(200)).body.total as number;
  const id = await world.product(`Home ${randomUUID().slice(0, 4)}`);
  const order = (await world.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId: id, quantity: 1 }] }).expect(201)).body;
  await page.goto('/en/app');
  const card = main.getByRole('link', { name: new RegExp(order.orderNumber) });
  await expect(card).toContainText(orderStatus.placed);
  if (running === 0) await expect(main.getByText(/All my current orders/)).toBeHidden();
  // Nothing is owed yet, so nothing is said about it
  await expect(main.getByText(home.iOwe)).toBeHidden();
  await expect(main.getByRole('link', { name: home.seeProducts })).toBeVisible();
  await main.getByRole('link', { name: home.fromList }).click();
  await expect(page).toHaveURL(/\/app\/shortage-list$/);

  await page.goto('/en/app');
  await main.getByRole('searchbox').fill('Home');
  await main.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/\/app\/catalog\?q=Home$/);
  expect(problems).toEqual([]);
});
