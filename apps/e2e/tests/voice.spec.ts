import { expect, fill, loggedIn, test, texts } from './app';

// Ordering by voice (C-121). The test server has no keys, so the two requests that need them are answered here.
// The recording itself is real: Chromium records from a fake microphone.

const t = texts.ar;

test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

test('without the keys, the card says ordering by voice is not ready', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'customer');
  await page.goto('/ar/app/shortage-list');
  await expect(page.getByRole('heading', { name: t.shortageList.voiceTitle })).toBeVisible();
  await expect(page.getByText(t.shortageList.voice_not_configured)).toBeVisible();
  await expect(page.getByRole('button', { name: t.shortageList.record })).toBeHidden();
  expect(problems).toEqual([]);
});

// A page on which voice is ready, and what it sent
async function ready(page: import('./app').Page, productId: string) {
  const sent: Array<{ file: { mediaType: string; data: string } }> = [];
  const on = { available: true, reason: null };
  await page.route('**/api/v1/ai/status', (route) => route.fulfill({ json: { ...on, voice: on } }));
  const product = { id: productId, nameAr: 'Spoken Syrup', nameEn: 'Spoken Syrup', productType: 'cosmetic', strength: null, inStock: true };
  await page.route('**/api/v1/shortage-lists/match-voice', (route) => {
    sent.push(route.request().postDataJSON() as (typeof sent)[number]);
    return route.fulfill({
      json: {
        rows: [{ text: 'Spoken Syrup', barcode: null, quantity: 10, status: 'found', via: 'name', product, candidates: [] }],
        unavailable: null,
        truncated: false,
        heard: 'Spoken Syrup عشرة',
      },
    });
  });
  return sent;
}

test('a spoken list is recorded, checked, and added to the cart', async ({ browser, world }) => {
  const id = await world.product('Spoken Syrup');
  const { page, problems } = await loggedIn(browser, world, 'customer', { permissions: ['microphone'] });
  const sent = await ready(page, id);
  await page.goto('/ar/app/shortage-list');

  await page.getByRole('button', { name: t.shortageList.record }).click();
  await expect(page.getByRole('status').filter({ hasText: t.voice.recording })).toBeVisible();
  await expect(page.getByText('0:01 / 2:00')).toBeVisible();
  await page.getByRole('button', { name: t.voice.finish }).click();

  await expect(page.getByText('Spoken Syrup عشرة')).toBeVisible();
  await expect(page.getByText(t.shortageList.checkNumbers)).toBeVisible();
  expect(sent).toHaveLength(1);
  // A real recording of the browser, in the form the server takes: webm starts with 1A45DFA3
  expect(sent[0]!.file.mediaType).toBe('audio/webm');
  expect(Buffer.from(sent[0]!.file.data, 'base64').subarray(0, 4).toString('hex')).toBe('1a45dfa3');

  // The quantity was heard wrong
  await page.getByLabel(t.shortageList.quantity, { exact: true }).fill('3');

  // Saying more adds a row and keeps the change
  await page.getByRole('button', { name: t.shortageList.sayMore }).click();
  await page.getByRole('button', { name: t.voice.finish }).click();
  await expect(page.getByLabel(t.shortageList.quantity, { exact: true })).toHaveCount(2);
  await expect(page.getByLabel(t.shortageList.quantity, { exact: true }).first()).toHaveValue('3');

  await page.getByRole('button', { name: fill(t.shortageList.addToCart, { n: 2 }) }).click();
  await expect(page).toHaveURL(/\/cart/);
  // The same product twice is one line: 3 + 10, at 10.00 each
  await expect(page.getByText('130.00').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('cancel sends nothing', async ({ browser, world }) => {
  const { page, problems } = await loggedIn(browser, world, 'customer', { permissions: ['microphone'] });
  const sent = await ready(page, '00000000-0000-4000-8000-000000000000');
  await page.goto('/ar/app/shortage-list');
  await page.getByRole('button', { name: t.shortageList.record }).click();
  await expect(page.getByRole('button', { name: t.voice.finish })).toBeVisible();
  await page.getByRole('button', { name: t.app.cancel }).click();
  await expect(page.getByRole('button', { name: t.shortageList.record })).toBeEnabled();
  // Long enough for a stopped recorder to have sent something
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(0);
  expect(problems).toEqual([]);
});
