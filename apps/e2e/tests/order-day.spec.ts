import { expect, loggedIn, test, texts } from './app';

const t = texts.ar;

// The most important path of the app: one order, from the pharmacy's phone to a paid invoice.
// Every person uses their own phone, as on a real day.
test('an order goes from the cart to a paid invoice', async ({ browser, world }) => {
  test.setTimeout(120_000);
  const name = 'كريم اليوم';
  await world.product(name, { batches: true, price: '12.50' });
  const phones = {
    customer: await loggedIn(browser, world, 'customer'),
    keeper: await loggedIn(browser, world, 'stock_manager'),
    manager: await loggedIn(browser, world, 'delivery_manager'),
    driver: await loggedIn(browser, world, 'delivery'),
    accountant: await loggedIn(browser, world, 'accountant'),
  };
  const { customer, keeper, manager, driver, accountant } = Object.fromEntries(Object.entries(phones).map(([k, v]) => [k, v.page])) as Record<keyof typeof phones, (typeof phones)['customer']['page']>;

  // The pharmacy orders 2 pieces
  await customer.goto('/ar/app/catalog');
  const add = customer.getByRole('button', { name: `${t.catalog.add}: ${name}` });
  await add.click();
  await add.click();
  await customer.goto('/ar/app/cart');
  await expect(customer.getByText('25.00').first()).toBeVisible();
  await customer.getByRole('button', { name: t.cart.place }).click();
  await expect(customer).toHaveURL(/\/orders\/[0-9a-f-]{36}/);
  const id = /orders\/([0-9a-f-]{36})/.exec(customer.url())![1]!;
  const orderNumber = (await world.as.owner.get(`/api/v1/orders/${id}`)).body.orderNumber as string;

  // The warehouse accepts and prepares it
  await keeper.goto(`/ar/app/orders/${id}`);
  await keeper.getByRole('button', { name: t.orders.accept, exact: true }).click();
  await keeper.locator(`a[href$="/orders/${id}/prepare"]`).click();
  await keeper.getByRole('button', { name: t.prepare.useRecommended }).click();
  await keeper.getByRole('button', { name: `${t.prepare.savePicks} (2)` }).click();
  await keeper.getByRole('button', { name: t.prepare.confirm }).click();
  await expect(keeper).toHaveURL(new RegExp(`/orders/${id}$`));

  // The delivery manager puts it in a trip
  await manager.goto('/ar/app/delivery');
  await manager.locator('label', { hasText: orderNumber }).getByRole('checkbox').check();
  await manager.getByLabel(t.delivery.person).selectOption(world.userIds.delivery);
  await manager.getByRole('button', { name: t.delivery.createTrip }).click();
  await expect(manager).toHaveURL(/\/trips\//);

  // The delivery person takes it there and collects the money
  await driver.goto('/ar/app/my-trips');
  await driver.locator('main a[href*="/trips/"]').first().click();
  await driver.getByRole('button', { name: t.delivery.start, exact: true }).click();
  await driver.getByRole('button', { name: t.delivery.deliver, exact: true }).click();
  await driver.getByRole('button', { name: `✓ ${t.delivery.deliver}` }).click();
  await driver.getByRole('button', { name: `${t.delivery.pay} (25.00)` }).click();
  await driver.getByRole('button', { name: t.delivery.pay, exact: true }).click();
  await expect(driver.getByText(t.delivery.waitingConfirm)).toBeVisible();

  // The accountant confirms it
  await accountant.goto('/ar/app/payments');
  await accountant.getByRole('button', { name: `✓ ${t.billing.confirm}` }).click();
  await expect(accountant.getByText(t.billing.none)).toBeVisible();

  // And the pharmacy sees a paid invoice
  await customer.goto('/ar/app/invoices');
  await customer.getByRole('button', { name: t.billing.all, exact: true }).click();
  await expect(customer.getByText(t.billing.status_paid, { exact: true }).first()).toBeVisible();

  expect(Object.values(phones).flatMap((p) => p.problems)).toEqual([]);
});

test('when a "must have" product is short, the customer decides', async ({ browser, world }) => {
  const productId = await world.product('منتج مهم', { price: '10.00' });
  const order = (await world.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: [{ productId, quantity: 5, mustHave: true }] }).expect(201)).body;

  const keeper = (await loggedIn(browser, world, 'stock_manager')).page;
  await keeper.goto(`/ar/app/orders/${order.id}`);
  await keeper.getByRole('button', { name: t.orders.changeQty }).click();
  await keeper.getByPlaceholder(t.orders.newQty).fill('3');
  await keeper.getByRole('button', { name: t.orders.acceptWithChanges }).click();
  await expect(keeper.getByRole('button', { name: t.orders.acceptWithChanges })).toBeHidden();

  const { page, problems } = await loggedIn(browser, world, 'customer');
  await page.goto(`/ar/app/orders/${order.id}`);
  await expect(page.getByText(t.orders.answerTitle)).toBeVisible();
  await page.getByRole('button', { name: t.orders.acceptChange }).click();
  await expect(page.getByText(t.orders.answerTitle)).toBeHidden();
  expect((await world.as.owner.get(`/api/v1/orders/${order.id}`)).body).toMatchObject({ status: 'accepted', total: '30.00' });
  expect(problems).toEqual([]);
});

test('a pasted shortage list becomes a cart and an order', async ({ browser, world }) => {
  await world.product('Congestal Tablets');
  await world.product('Nivea Soft Cream');
  const { page, problems } = await loggedIn(browser, world, 'customer');
  await page.goto('/ar/app/shortage-list');
  await page.getByLabel(t.shortageList.textLabel).fill('Congestal Tablets 4 boxes\nNivea Soft Cream 2');
  await page.getByRole('button', { name: t.shortageList.readText }).click();
  await page.getByRole('button', { name: t.shortageList.addToCart.split('{')[0] }).click();
  await expect(page).toHaveURL(/\/cart/);
  await expect(page.getByText('60.00').first()).toBeVisible();
  await page.getByRole('button', { name: t.cart.place }).click();
  await expect(page).toHaveURL(/\/orders\//);
  expect(problems).toEqual([]);
});
