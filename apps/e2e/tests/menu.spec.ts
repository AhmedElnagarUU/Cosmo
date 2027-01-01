import { randomUUID } from 'node:crypto';
import { employee, expect, loggedIn, test, texts } from './app';

const { nav, reasons, billing, notifications, orders } = texts.en;
const desktop = { viewport: { width: 1280, height: 800 } };

test('the number on "Orders" and the news of an order (OWN-09, C-46)', async ({ browser, busy }) => {
  const { page, problems } = await loggedIn(browser, busy, 'owner', desktop);
  await page.goto('/en/app/products');
  const link = page.getByRole('complementary').getByRole('link', { name: new RegExp(`^${nav.orders}`) });
  // How many wait now. Nothing is shown for zero
  const waiting = (await busy.as.owner.get('/api/v1/orders?status=placed').expect(200)).body.total as number;
  const shown = (n: number) => (n ? `${nav.orders}${n}` : nav.orders);
  await expect(link).toHaveText(shown(waiting));

  const product = (await busy.as.owner.get('/api/v1/products').expect(200)).body.items[0];
  const order = (await busy.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId: product.id, quantity: 1 }] }).expect(201)).body;
  // The next tap shows it. Tabs of one link: the lists of the products
  await page.getByRole('main').getByRole('link', { name: nav.stock, exact: true }).click();
  await expect(page).toHaveURL(/\/app\/stock$/);
  await expect(link).toHaveText(shown(waiting + 1));

  // A tap on the message opens the order, and the message is read
  await page.goto('/en/app/notifications');
  const news = page.getByRole('main').getByRole('listitem').first();
  await expect(news).toContainText(order.orderNumber);
  await expect(news).toContainText(notifications.new);
  await news.getByRole('button').click();
  await expect(page).toHaveURL(new RegExp(`/app/orders/${order.id}$`));

  // Rejecting asks for a reason, and says so when it is missing (C-24)
  await page.getByRole('button', { name: orders.reject, exact: true }).click();
  const window = page.getByRole('dialog');
  await window.getByRole('button', { name: orders.reject, exact: true }).click();
  await expect(window.getByText(reasons.missing)).toBeVisible();
  await window.getByRole('button', { name: reasons.notAvailable }).click();
  await window.getByRole('button', { name: orders.reject, exact: true }).click();
  await expect(window).toBeHidden();
  await expect(page.getByText(reasons.notAvailable).first()).toBeVisible();
  await page.goto('/en/app/notifications');
  await expect(link).toHaveText(shown(waiting));
  expect(problems).toEqual([]);
});

test('a payment is rejected with a reason, and the log has the name (C-27, OWN-10)', async ({ browser, busy }) => {
  const payment = (await busy.as.owner.get('/api/v1/payments?status=waiting').expect(200)).body.items[0];
  expect(payment).toBeTruthy();
  const samira = await employee(busy, 'Samira Adel', ['money']);
  const { page, problems } = await loggedIn(browser, busy, samira);
  await page.goto('/en/app/payments');
  await page.getByRole('button', { name: billing.reject, exact: true }).first().click();
  const window = page.getByRole('dialog');
  await window.getByRole('button', { name: billing.reject, exact: true }).click();
  await expect(window.getByText(reasons.missing)).toBeVisible();
  const reason = `Not in the account ${randomUUID().slice(0, 4)}`;
  await window.getByLabel(reasons.reason).fill(reason);
  // The list of the first tab answers late: it must not replace the tab opened after it
  await page.route('**/payments?status=waiting', async (r) => {
    await new Promise((ok) => setTimeout(ok, 1500));
    await r.continue();
  });
  await window.getByRole('button', { name: billing.reject, exact: true }).click();
  await expect(window).toBeHidden();
  await page.getByRole('button', { name: billing.rejected, exact: true }).click();
  await expect(page.getByText(reason)).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(page.getByText(reason)).toBeVisible();
  expect(problems).toEqual([]);

  // A person with only the new box reads it, with the name
  const reader = await employee(busy, 'Reader Samir', ['activity']);
  const { page: log } = await loggedIn(browser, busy, reader);
  await log.goto('/en/app');
  await expect(log).toHaveURL(/\/app\/activity$/);
  await expect(log.getByRole('listitem').filter({ hasText: reason })).toContainText('Samira Adel');
});
