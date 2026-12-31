import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePdf } from '../src/core/pdf';
import { invoiceHtml } from '../src/modules/billing/invoice-pdf';
import { client, setup } from './helpers';
import { newWorld, steps, type World } from './world';

// The invoice as a PDF (C-115). It needs Chrome, Edge, or CHROMIUM_PATH.

const { app, ownerDb } = setup();
let w: World;
let invoiceId: string;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
  await steps(w).delivered(await w.product('Panadol'), 4);
  invoiceId = (await w.as.accountant.get('/api/v1/invoices').expect(200)).body.items[0].id;
}, 60_000);
afterAll(closePdf);

const pdfOf = (who: ReturnType<typeof client>, id = invoiceId) => who.get(`/api/v1/invoices/${id}/pdf`).buffer(true).parse((res, done) => {
  const parts: Buffer[] = [];
  res.on('data', (c: Buffer) => parts.push(c));
  res.on('end', () => done(null, Buffer.concat(parts)));
});

describe('the invoice as a PDF (C-115, ACC-07)', () => {
  it('is a real file with the invoice number, for the wholesaler and its customer', async () => {
    // Many taps at the same moment wait for each other
    const all = await Promise.all([w.as.accountant, w.as.customer, w.owner, w.owner, w.owner].map((c) => pdfOf(c)));
    for (const r of all) {
      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.headers['content-disposition']).toMatch(/^attachment; filename="INV-\d{4}-\d{5}\.pdf"$/);
      expect(r.headers['cache-control']).toContain('no-store');
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    }
  });

  it('is refused for another customer', async () => {
    const other = await newWorld(ownerDb, app);
    expect((await pdfOf(other.owner)).status).toBe(404);
    expect((await pdfOf(other.as.customer)).status).toBe(404);
  });

  it('shows what C-79 asks for, and no name can become code', async () => {
    const inv = (await w.owner.get(`/api/v1/invoices/${invoiceId}`).expect(200)).body;
    const html = invoiceHtml({ ...inv, paymentChoice: 'credit', dueDate: '2027-01-30', customer: { ...inv.customer, businessName: '<script>x</script> & "Co"' } }, 'ar', '2026-12-31');
    for (const x of [inv.invoiceNumber, inv.orderNumber, inv.total, inv.remaining, inv.wholesaler.name, inv.lines[0].product.nameAr, '2027/01/30', 'dir="rtl"']) expect(html).toContain(x);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('ملغاة');
    const en = invoiceHtml({ ...inv, status: 'cancelled' }, 'en', '2026-12-31');
    for (const x of ['dir="ltr"', 'Cancelled', inv.lines[0].product.nameEn]) expect(en).toContain(x);
  });
});
