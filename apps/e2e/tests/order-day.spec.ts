import { API, employee, expect, fill, loggedIn, test, texts } from './app';
import { newWorld, steps } from '../../api/tests/world';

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
  // The quantity can be typed here, and an empty box does not become 1 (CUS-05)
  const quantity = customer.getByRole('textbox', { name: `${t.catalog.quantity}: ${name}` });
  await quantity.fill('');
  await expect(quantity).toHaveValue('');
  await quantity.fill('3');
  await customer.getByRole('button', { name: `${t.catalog.less}: ${name}` }).click();
  await expect(quantity).toHaveValue('2');
  await customer.goto('/ar/app/cart');
  await expect(customer.getByText('25.00').first()).toBeVisible();
  await customer.getByRole('button', { name: t.cart.place }).click();
  await expect(customer).toHaveURL(/\/orders\/[0-9a-f-]{36}/);
  const id = /orders\/([0-9a-f-]{36})/.exec(customer.url())![1]!;
  const orderNumber = (await world.as.owner.get(`/api/v1/orders/${id}`)).body.orderNumber as string;

  // The warehouse accepts and prepares it
  await keeper.goto(`/ar/app/orders/${id}`);
  await keeper.getByRole('button', { name: t.orders.acceptAndPrepare }).click();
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
  await driver.getByRole('button', { name: fill(t.delivery.deliverPaid, { amount: '25.00' }) }).click();
  await expect(driver.getByText(t.delivery.waitingConfirm)).toBeVisible();
  // Nothing is left to collect, so nothing says so
  await expect(driver.getByText(t.delivery.toCollect)).toHaveCount(0);

  // The accountant enters the cash once. It is right, so the payment is confirmed and the trip closes.
  await accountant.goto('/ar/app/delivery');
  await accountant.locator('main a[href*="/trips/"]').first().click();
  await accountant.getByLabel(t.delivery.amount).fill('25.00');
  await accountant.getByRole('button', { name: t.billing.save, exact: true }).click();
  await expect(accountant.getByText(t.billing.cashMatches, { exact: true })).toBeVisible();
  await expect(accountant.getByText(t.delivery.closed, { exact: true })).toBeVisible();

  // And the pharmacy sees a paid invoice
  await customer.goto('/ar/app/invoices');
  await customer.getByRole('button', { name: t.billing.all, exact: true }).click();
  await expect(customer.getByText(t.billing.status_paid, { exact: true }).first()).toBeVisible();

  expect(Object.values(phones).flatMap((p) => p.problems)).toEqual([]);
});

test('an order with 10 products is picked in 2 taps', async ({ browser, world }) => {
  const names = Array.from({ length: 10 }, (_, i) => `Two taps ${i}`);
  const products = await Promise.all(names.map((n) => world.product(n, { batches: true })));
  const order = (await world.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: products.map((productId) => ({ productId, quantity: 3 })) }).expect(201)).body;
  const { page, problems } = await loggedIn(browser, world, 'stock_manager');
  await page.goto(`/ar/app/orders/${order.id}`);
  await page.getByRole('button', { name: t.orders.acceptAndPrepare }).click();
  await page.getByRole('button', { name: t.prepare.confirm }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
  expect((await world.as.owner.get(`/api/v1/orders/${order.id}`)).body.status).toBe('ready');
  expect(problems).toEqual([]);
});

test('a different batch, and less found, change only their own product', async ({ browser, world }) => {
  const names = ['Pick one', 'Pick two', 'Pick three'];
  const products = [];
  for (const n of names) products.push(await world.product(n, { batches: true }));
  const order = (await world.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: products.map((productId) => ({ productId, quantity: 4 })) }).expect(201)).body;
  await world.as.stock_manager.post(`/api/v1/orders/${order.id}/accept`).expect(200);
  const { page, problems } = await loggedIn(browser, world, 'stock_manager');
  await page.goto(`/en/app/orders/${order.id}/prepare`);
  const e = texts.en.prepare;
  const open = (n: string) => page.getByRole('button', { name: `${e.different}: ${n}` }).click();
  const all = page.getByRole('button', { name: e.confirm });

  // One piece comes from another batch. Until the numbers are right, nothing can be confirmed.
  await open('Pick one');
  await page.getByLabel(/B1/).fill('3');
  await expect(all).toBeDisabled();
  await page.getByLabel(/B2/).fill('1');
  await expect(all).toBeEnabled();

  // Less was found of the second. The numbers of the first stay (they were lost before).
  await open('Pick two');
  await page.getByRole('button', { name: e.lessFound }).nth(1).click();
  await page.getByLabel(e.newQty).fill('2');
  await page.getByRole('button', { name: texts.en.app.save, exact: true }).click();
  await expect(page.getByText(fill(e.need, { n: 2 }), { exact: true })).toBeVisible();
  await expect(page.getByLabel(/B1/)).toHaveValue('3');
  await all.click();
  await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));

  const saved = (await world.as.stock_manager.get(`/api/v1/orders/${order.id}/preparation`)).body;
  expect(saved.status).toBe('ready');
  expect(saved.lines.map((l: { picks: Array<{ quantity: number }> }) => l.picks.map((p) => p.quantity).sort())).toEqual([[1, 3], [2], [4]]);
  expect(problems).toEqual([]);
});

test('ticks help the person, and a problem reaches the manager', async ({ browser, world }) => {
  const products = [await world.product('Tick one', { batches: true }), await world.product('Tick two', { batches: true })];
  const order = (await world.as.customer.post('/api/v1/orders', { paymentChoice: 'on_arrival', lines: products.map((productId) => ({ productId, quantity: 1 })) }).expect(201)).body;
  await world.as.stock_manager.post(`/api/v1/orders/${order.id}/accept`).expect(200);
  // This person only prepares, so someone else solves the problem
  const { page, problems } = await loggedIn(browser, world, await employee(world, 'Nada Prepares', ['preparation']));
  const { prepare, orders, reasons } = texts.en;
  await page.goto(`/en/app/orders/${order.id}/prepare`);
  await page.getByRole('checkbox', { name: 'Tick one' }).check();
  await expect(page.getByText(fill(prepare.ticked, { n: 1, all: 2 }), { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Tick one' })).toBeChecked();

  await page.getByRole('button', { name: prepare.problem }).click();
  await page.getByRole('button', { name: reasons.damaged }).click();
  await page.getByRole('dialog').getByRole('button', { name: prepare.sendToManager }).click();
  await expect(page.getByRole('main').getByText(reasons.damaged)).toBeVisible();

  // The owner finds it on the home page. Meanwhile the order is finished, without the second tick.
  const owner = await loggedIn(browser, world, 'owner');
  await owner.page.goto('/en/app');
  await owner.page.getByRole('link', { name: /Solve a problem/ }).click();
  await owner.page.locator(`main a[href$="/app/orders/${order.id}"]`).click();
  await page.getByRole('button', { name: prepare.confirm }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
  await expect(page.getByRole('button', { name: orders.solve })).toBeHidden();
  await owner.page.getByRole('button', { name: orders.solve }).click();
  await expect(owner.page.getByText(orders.problemSolved)).toBeVisible();
  expect([...problems, ...owner.problems]).toEqual([]);
});

test('an order that someone else prepares says who, and the owner can take it over', async ({ browser, world }) => {
  const order = await steps(world).order(await world.product('Taken', { batches: true }), 1);
  await world.as.stock_manager.post(`/api/v1/orders/${order.id}/accept`, { prepare: true }).expect(200);
  const { page, problems } = await loggedIn(browser, world, 'owner');
  const { prepare } = texts.en;
  await page.goto(`/en/app/orders/${order.id}`);
  await expect(page.getByText(/is preparing this order/)).toBeVisible();
  await expect(page.getByRole('link', { name: prepare.continue })).toBeHidden();
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: prepare.takeOver }).click();
  await page.getByRole('button', { name: prepare.confirm }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
  expect((await world.as.owner.get(`/api/v1/orders/${order.id}`)).body.status).toBe('ready');
  expect(problems).toEqual([]);
});

test('someone who only accepts orders sees "Accept", and the order waits for the warehouse', async ({ browser, world }) => {
  const order = await steps(world).order(await world.product('Accept only'), 1);
  const person = await employee(world, 'Nada Accepts', ['orders']);
  const { page, problems } = await loggedIn(browser, world, person);
  await page.goto(`/ar/app/orders/${order.id}`);
  await page.getByRole('button', { name: t.orders.accept, exact: true }).click();
  await expect(page.getByRole('button', { name: t.orders.accept, exact: true })).toBeHidden();
  expect((await world.as.owner.get(`/api/v1/orders/${order.id}`)).body.status).toBe('accepted');
  expect(problems).toEqual([]);
});

test('the only delivery person is already chosen', async ({ browser, ownerDb }) => {
  // Its own wholesaler: other tests add delivery people
  const w = await newWorld(ownerDb, API);
  const s = steps(w);
  const o = await s.order(await w.product('One driver'), 1);
  await s.accept(o.id);
  await s.prepare(o.id);
  const { page, problems } = await loggedIn(browser, w, 'delivery_manager');
  await page.goto('/ar/app/delivery');
  await expect(page.getByLabel(t.delivery.person)).toHaveValue(w.userIds.delivery);
  // Two taps: the order, and the trip
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: t.delivery.createTrip }).click();
  await expect(page).toHaveURL(/\/trips\//);
  expect(problems).toEqual([]);
});

test('the other ways to end a stop, and cash that is not right', async ({ browser, world }) => {
  const s = steps(world);
  const product = await world.product('Stops', { price: '10.00' });
  const ids: string[] = [];
  for (const q of [1, 2, 3, 4, 5]) {
    const o = await s.order(product, q);
    await s.accept(o.id);
    await s.prepare(o.id);
    ids.push(o.id);
  }
  const trip = await s.start((await s.trip(ids)).id);
  const { page, problems } = await loggedIn(browser, world, 'delivery');
  const d = texts.en.delivery;
  await page.goto(`/en/app/trips/${trip.id}`);
  const stop = (n: number) => page.locator('.card', { hasText: fill(d.position, { n }) });
  const tap = (n: number, name: string) => stop(n).getByRole('button', { name, exact: true }).click();

  await tap(1, `✓ ${fill(d.deliverPaid, { amount: '10.00' })}`);
  await expect(stop(1).getByText(d.waitingConfirm)).toBeVisible();
  // InstaPay needs its number
  await tap(2, d.otherPayment);
  await stop(2).getByLabel(d.reference).fill('IP-77');
  await tap(2, `✓ ${d.deliver}`);
  await expect(stop(2).getByText('IP-77')).toBeVisible();
  // Nothing paid
  await tap(3, d.otherPayment);
  await stop(3).getByLabel(d.method).selectOption('none');
  await tap(3, `✓ ${d.deliver}`);
  await expect(stop(3).getByRole('button', { name: `${d.pay} (30.00)` })).toBeVisible();
  // One piece refused: the customer pays for the rest
  await tap(4, d.someRefused);
  await stop(4).getByRole('spinbutton').fill('1');
  await stop(4).getByLabel(d.refusedReason).fill('Broken box');
  await tap(4, `✓ ${d.deliver}`);
  await tap(4, `${d.pay} (30.00)`);
  await tap(4, d.pay);
  await expect(stop(4).getByText(d.waitingConfirm)).toBeVisible();
  await tap(5, d.failed);
  await tap(5, d.failed);
  await expect(page.getByText(fill(d.cashTotal, { amount: '40.00' }))).toBeVisible();
  expect(problems).toEqual([]);

  // 5 pounds are missing: nothing is confirmed by itself, and each payment is checked here
  const money = await loggedIn(browser, world, 'accountant');
  const b = texts.en.billing;
  await money.page.goto(`/en/app/trips/${trip.id}`);
  await money.page.getByLabel(d.amount).fill('35');
  await money.page.getByLabel(b.cashNote).fill('Five missing');
  await money.page.getByRole('button', { name: b.save, exact: true }).click();
  await expect(money.page.getByText(b.cashDiffers)).toBeVisible();
  const confirm = money.page.getByRole('button', { name: `✓ ${b.confirm}` });
  await expect(confirm).toHaveCount(3);
  for (const left of [2, 1, 0]) {
    await confirm.first().click();
    await expect(confirm).toHaveCount(left);
  }
  await expect(money.page.getByText(d.closed, { exact: true })).toBeVisible();
  expect(money.problems).toEqual([]);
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

test('the pharmacy sees what expires soon before it orders (C-122)', async ({ browser, world }) => {
  const name = 'كريم قريب';
  const productId = await world.product(name, { batches: true });
  const expiryDate = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await world.as.owner.post('/api/v1/stock/adjustments', { productId, reason: 'Opening', newBatch: { batchNumber: 'SOON', expiryDate }, countedQuantity: 5 }).expect(201);
  const near = new RegExp(t.catalog.nearestExpiry.split('{')[0]!);
  const { page, problems } = await loggedIn(browser, world, 'customer', { viewport: { width: 360, height: 740 } });
  await page.goto(`/ar/app/catalog?q=${encodeURIComponent(name)}`);
  await expect(page.getByText(near)).toBeVisible();
  await page.getByRole('button', { name: `${t.catalog.add}: ${name}` }).click();
  await page.goto('/ar/app/cart');
  await expect(page.getByText(near)).toBeVisible();
  expect(problems).toEqual([]);
});
