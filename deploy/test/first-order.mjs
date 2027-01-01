// The first day of a new wholesaler, through the real website address: log in, add a product and a pharmacy,
// order, accept, prepare, deliver, and open the invoice as a PDF.
// Usage: node first-order.mjs <website> <login code> <owner phone> <temporary password>
import assert from 'node:assert/strict';

const [site, loginCode, ownerPhone, firstPassword] = process.argv.slice(2);
const password = 'a-good-password-1';

async function person(phone, temporary) {
  let cookie = '';
  const call = async (method, path, body, expected = [200, 201]) => {
    const r = await fetch(`${site}/api/v1${path}`, {
      method,
      headers: { Origin: site, 'Content-Type': 'application/json', Cookie: cookie, 'Idempotency-Key': crypto.randomUUID() },
      body: body && JSON.stringify(body),
    });
    const set = r.headers.get('set-cookie');
    if (set) {
      cookie = set.split(';')[0];
      if (site.startsWith('https')) assert.match(set, /Secure/, 'the login cookie must travel only over HTTPS');
      assert.match(set, /HttpOnly/);
    }
    if (!expected.includes(r.status)) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
    return r.headers.get('content-type')?.includes('json') ? r.json() : Buffer.from(await r.arrayBuffer());
  };
  await call('POST', '/auth/login', { loginCode, phone, password: temporary });
  await call('POST', '/auth/change-password', { currentPassword: temporary, newPassword: password });
  return { get: (p, e) => call('GET', p, undefined, e), post: (p, b = {}, e) => call('POST', p, b, e) };
}

const page = await fetch(`${site}/ar/login/${loginCode}`);
assert.equal(page.status, 200);
assert.match(await page.text(), /dir="rtl"/);

const owner = await person(ownerPhone, firstPassword);
const product = await owner.post('/products', { productType: 'cosmetic', nameAr: 'كريم', nameEn: 'Cream', sellingPrice: '12.50', trackBatches: false, cosmetic: {} });
await owner.post('/stock/adjustments', { productId: product.id, reason: 'Opening', countedQuantity: 20 });
const shop = await owner.post('/customers', { businessName: 'صيدلية الشفاء', contactPerson: 'سارة', phone: '01100000001', address: 'الجيزة' });
const pharmacy = await person(shop.firstLogin.phone, shop.firstLogin.temporaryPassword);

const order = await pharmacy.post('/orders', { paymentChoice: 'on_arrival', lines: [{ productId: product.id, quantity: 2 }] });
assert.equal(order.total, '25.00');
await pharmacy.get('/employees', [403]);
await owner.post(`/orders/${order.id}/accept`, { prepare: true });
const view = await owner.get(`/orders/${order.id}/preparation`);
await owner.post(`/orders/${order.id}/confirm-preparation`, { lines: view.lines.map((l) => ({ orderLineId: l.orderLineId, picks: l.recommended })) });

const staff = await owner.post('/employees', { name: 'يوسف علي', phone: '01000000002', boxes: ['my_deliveries'] });
const driver = await person('01000000002', staff.temporaryPassword);
const trip = await owner.post('/trips', { deliveryPersonId: staff.employee.userId, orderIds: [order.id] });
const started = await driver.post(`/trips/${trip.id}/start`);
await driver.post(`/trip-stops/${started.stops[0].id}/deliver`, { payment: { method: 'cash', amount: '25.00' } });

const invoice = (await pharmacy.get('/invoices')).items[0];
const pdf = await pharmacy.get(`/invoices/${invoice.id}/pdf`);
assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
console.log(`Order ${order.orderNumber} works, and its invoice is a PDF of ${Math.round(pdf.length / 1024)} KB`);
