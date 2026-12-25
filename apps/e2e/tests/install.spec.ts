import { expect, test } from './app';

// A phone offers "Add to Home screen" only when these are right
test('the app can be installed on a phone', async ({ page, request }) => {
  await page.goto('/ar');
  const manifest = await (await request.get(await page.locator('link[rel=manifest]').getAttribute('href').then((h) => h!))).json();
  expect(manifest).toMatchObject({ name: 'Cosmo', display: 'standalone', start_url: '/' });
  const sizes = [];
  for (const icon of manifest.icons) {
    const r = await request.get(icon.src);
    expect(r.headers()['content-type']).toBe('image/png');
    // The size is written in the picture itself
    const png = await r.body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    sizes.push(icon.sizes);
  }
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1);
});
