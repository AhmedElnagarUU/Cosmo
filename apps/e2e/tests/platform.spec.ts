import { createPlatformAdmin } from '../../api/src/modules/platform/platform.auth';
import { codeForStep } from '../../api/src/modules/platform/totp';
import { expect, fill, PASSWORD, test, texts, uniqueCode, watch } from './app';

const t = texts.ar.platform;

// The six numbers an authenticator app shows for this secret
function codeOf(secret: string) {
  const bits = [...secret.replace(/\s/g, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  return codeForStep(bytes, Math.floor(Date.now() / 30_000));
}

test('the platform admin logs in, adds a wholesaler, and stops it', async ({ page, browser, ownerDb }) => {
  const code = uniqueCode();
  const key = Buffer.from(process.env.PLATFORM_KEY!, 'base64');
  const admin = await createPlatformAdmin(ownerDb, key, { email: `${code}@example.com`, name: 'Admin' });
  const problems = watch(page);

  await page.goto('/ar/platform/login');
  await page.getByLabel(t.email).fill(admin.email);
  await page.getByLabel(t.password).fill(admin.temporaryPassword);
  await page.getByLabel(t.code).fill(codeOf(admin.secret));
  await page.getByRole('button', { name: t.login }).click();
  await expect(page).toHaveURL(/change-password|platform/);
  await expect(page).not.toHaveURL(/login/);

  // The first login asks for an own password
  const p = texts.ar.changePassword;
  await page.getByLabel(p.current).fill(admin.temporaryPassword);
  await page.getByLabel(p.new).first().fill(PASSWORD);
  await page.getByLabel(p.repeat).fill(PASSWORD);
  await page.getByRole('button', { name: p.submit }).click();
  await expect(page.getByLabel(p.repeat)).toBeHidden();

  await page.goto('/ar/platform/new');
  await page.getByLabel(t.name).fill('شركة النور');
  await page.getByLabel(t.loginCode).fill(code);
  await page.getByLabel(t.ownerName).fill('أحمد');
  await page.getByLabel(t.ownerPhone).fill('01012345678');
  await page.getByRole('button', { name: t.create }).click();
  await expect(page.getByText(fill(t.created, { name: 'شركة النور' }))).toBeVisible();

  await page.getByRole('link', { name: t.open }).click();
  await page.getByRole('button', { name: t.stop }).click();
  await page.getByRole('button', { name: t.stopConfirm }).click();
  await expect(page.getByText(t.nowStopped)).toBeVisible();
  expect(problems.filter((x) => !x.includes('/me'))).toEqual([]);

  // The people of a stopped wholesaler cannot log in
  const other = await (await browser.newContext()).newPage();
  await other.goto(`/ar/login/${code}`);
  await other.getByLabel(texts.ar.login.phone).fill('01012345678');
  await other.getByLabel(texts.ar.login.password).fill('any-password');
  await other.getByRole('button', { name: texts.ar.login.submit }).click();
  await expect(other.getByRole('alert').filter({ hasText: /./ })).toBeVisible();
});
