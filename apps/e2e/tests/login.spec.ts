import { uniquePhone } from '../../api/tests/helpers';
import { expect, PASSWORD, test, texts } from './app';

const t = texts.ar;

test('the first login asks for an own password, and a wrong password is refused', async ({ page, world }) => {
  const phone = uniquePhone();
  const { temporaryPassword } = (await world.as.owner.post('/api/v1/employees', { name: 'منى Samir', phone, boxes: ['selling'] }).expect(201)).body;
  const login = async (password: string) => {
    await page.getByLabel(t.login.phone).fill(phone);
    await page.getByLabel(t.login.password).fill(password);
    await page.getByRole('button', { name: t.login.submit }).click();
  };

  // A page of the app without a login goes to the start
  await page.goto('/ar/app/orders');
  await expect(page).not.toHaveURL(/\/app/);

  await page.goto(`/ar/login/${world.loginCode}`);
  await login('wrong-password');
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toBeVisible();
  await login(temporaryPassword);

  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel(t.changePassword.current).fill(temporaryPassword);
  await page.getByLabel(t.changePassword.new, { exact: false }).first().fill(PASSWORD);
  await page.getByLabel(t.changePassword.repeat).fill('something-else');
  await page.getByRole('button', { name: t.changePassword.submit }).click();
  await expect(page.getByText(t.changePassword.mismatch)).toBeVisible();
  await page.getByLabel(t.changePassword.repeat).fill(PASSWORD);
  await page.getByRole('button', { name: t.changePassword.submit }).click();
  // With one box, the app opens on its screen (BOX-02)
  await expect(page).toHaveURL(/\/ar\/app\/cart$/);

  // Log out, and the app is closed again
  await page.getByRole('button', { name: t.nav.openMenu }).click();
  await page.getByRole('button', { name: t.nav.logout }).click();
  await expect(page).toHaveURL(new RegExp(`/login/${world.loginCode}`));
  await page.goto('/ar/app');
  await expect(page).not.toHaveURL(/\/app$/);
});

test('the language button changes the language and the direction', async ({ page, world }) => {
  await page.goto(`/ar/login/${world.loginCode}`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByText(t.app.language, { exact: true }).click();
  await expect(page.getByRole('heading', { name: texts.en.login.title })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});
