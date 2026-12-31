import { readFile } from 'node:fs/promises';
import { steps } from '../../api/tests/world';
import { expect, loggedIn, test, texts } from './app';

// The invoice as a PDF, on WhatsApp, and on paper (C-115), on a phone, in Arabic

const phone = { viewport: { width: 390, height: 844 } };
const t = texts.ar.billing;

async function invoiceOf(world: Parameters<typeof steps>[0], name: string) {
  await steps(world).delivered(await world.product(name), 2);
  return (await world.as.accountant.get('/api/v1/invoices').expect(200)).body.items[0].id as string;
}

test('the pharmacy downloads its invoice as a PDF', async ({ browser, world }) => {
  const id = await invoiceOf(world, 'Pdf one');
  const { page, problems } = await loggedIn(browser, world, 'customer', phone);
  await page.goto(`/ar/app/invoices/${id}`);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: t.pdf, exact: true }).click()]);
  expect(file.suggestedFilename()).toMatch(/^INV-\d{4}-\d{5}\.pdf$/);
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe('%PDF-');
  expect(problems).toEqual([]);
});

test('the invoice goes to WhatsApp, also when the phone wants a second tap or cannot share', async ({ browser, world }) => {
  const id = await invoiceOf(world, 'Pdf two');
  const { page, problems } = await loggedIn(browser, world, 'accountant', phone);
  // A phone that says no the first time, because making the file took too long
  await page.addInitScript(() => {
    const w = window as unknown as { shared: string[]; can: boolean };
    w.shared = [];
    w.can = true;
    let taps = 0;
    Object.assign(Navigator.prototype, {
      canShare: () => w.can,
      share: async (d: ShareData) => {
        if (++taps === 1) throw new DOMException('Too late', 'NotAllowedError');
        w.shared.push(`${d.files![0]!.name} ${d.files![0]!.type}`);
      },
    });
  });
  await page.goto(`/ar/app/invoices/${id}`);
  await page.getByRole('button', { name: t.whatsapp }).click();
  await page.getByRole('button', { name: t.tapAgain }).click();
  await expect(page.getByRole('button', { name: t.whatsapp })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual([expect.stringMatching(/^INV-.*\.pdf application\/pdf$/)]);

  // A computer that cannot share files: the file is saved, and the chat of the pharmacy is one tap away
  await page.evaluate(() => ((window as unknown as { can: boolean }).can = false));
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: t.whatsapp }).click()]);
  await expect(page.getByRole('link', { name: t.openWhatsapp })).toHaveAttribute('href', /^https:\/\/wa\.me\/201\d{9}\?text=/);
  expect(problems).toEqual([]);
});
