import { employee, expect, fill, loggedIn, test, texts } from './app';

// The name of a box, not a word in the sentence of another one
const named = (box: string) => new RegExp(`^${box}`);
const { boxes, nav, employees, app, activity } = texts.en;

test('the owner gives boxes, and the person sees only their work (BOX-01, BOX-02)', async ({ browser, world }) => {
  const { page: owner, problems } = await loggedIn(browser, world, 'owner');
  await owner.goto('/en/app/employees/new');
  await owner.getByRole('textbox', { name: employees.name }).fill('Hana');
  await owner.getByLabel(employees.phone).fill('01234567890');
  // Without a box nothing is saved, and nothing typed is lost
  await owner.getByRole('button', { name: app.save }).click();
  await expect(owner.getByText(boxes.chooseOne)).toBeVisible();
  await expect(owner.getByRole('textbox', { name: employees.name })).toHaveValue('Hana');

  await owner.getByRole('checkbox', { name: named(boxes.orders) }).check();
  await expect(owner.getByText(`${fill(boxes.willSee, { name: 'Hana' })} ${nav.orders}`, { exact: true })).toBeVisible();
  // Collecting cash and confirming it: a warning, not a block
  await owner.getByRole('checkbox', { name: named(boxes.my_deliveries) }).check();
  await owner.getByRole('checkbox', { name: named(boxes.money) }).check();
  await expect(owner.getByText(boxes.cashWarning)).toBeVisible();
  // One name is not enough, and everything typed stays (C-123)
  await owner.getByRole('button', { name: app.save }).click();
  await expect(owner.getByText(texts.en.errors.full_name_needed)).toBeVisible();
  await owner.getByRole('textbox', { name: employees.name }).fill('Hana Adel');
  await owner.getByRole('button', { name: app.save }).click();
  await expect(owner.getByText(texts.en.firstLogin.title).first()).toBeVisible();
  expect(problems.filter((p) => !p.includes('400 POST /api/v1/employees'))).toEqual([]);
});

test('a change of boxes shows at the next tap, and the activity screen says what changed (BOX-01)', async ({ browser, world }) => {
  const nada = await employee(world, 'Nada Samir', ['orders']);
  const { page, problems } = await loggedIn(browser, world, nada, { viewport: { width: 1280, height: 800 } });
  await page.goto('/en/app');
  await expect(page).toHaveURL(/\/app\/orders$/);
  await expect(page.getByRole('link', { name: nav.suppliers, exact: true })).toHaveCount(0);

  const { page: owner } = await loggedIn(browser, world, 'owner');
  await owner.goto(`/en/app/employees/${nada.id}`);
  await owner.getByRole('checkbox', { name: named(boxes.suppliers) }).check();
  await owner.getByRole('button', { name: app.save }).click();
  await expect(owner.getByText(app.saved)).toBeVisible();

  await page.getByRole('link', { name: nav.home, exact: true }).first().click();
  await expect(page.getByRole('link', { name: nav.suppliers, exact: true })).toBeVisible();
  await owner.goto('/en/app/activity');
  await expect(owner.getByText(fill(activity.boxesChanged, { before: boxes.orders, after: `${boxes.orders}, ${boxes.suppliers}` }))).toBeVisible();
  expect(problems).toEqual([]);
});

test("the owner's own page has no boxes to change (C-108)", async ({ browser, world }) => {
  const { page } = await loggedIn(browser, world, 'owner');
  const { employeeId } = (await world.as.owner.get('/api/v1/me')).body;
  await page.goto(`/en/app/employees/${employeeId}`);
  await expect(page.getByText(employees.ownerHelp)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});
