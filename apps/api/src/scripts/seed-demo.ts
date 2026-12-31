// Fills a new wholesaler with demo data, for trying the app and for screenshots.
// Everything goes through the real API, the same way a person would do it, so every business rule applies.
//
//   pnpm --filter @cosmo/api demo:seed
//   pnpm --filter @cosmo/api demo:seed --barcodes   only gives the products of a demo that is already there a barcode
//
// Never run it against production. Every demo account gets the password printed at the end.
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../app';
import { createDb, withTenant } from '../core/db';
import { createWholesaler } from '../modules/platform/platform.service';

const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const PASSWORD = 'Demo12345';
const LOGIN_CODE = process.argv.includes('--login-code') ? process.argv[process.argv.indexOf('--login-code') + 1]! : 'nour-pharma';

const db = createDb(process.env.DATABASE_URL!);
const ownerDb = createDb(process.env.MIGRATION_DATABASE_URL!);
const app = createApp(db);

type Body = Record<string, any>;
function client() {
  const agent = request.agent(app);
  const send = async (method: 'get' | 'post' | 'patch' | 'put', url: string, body?: object): Promise<Body> => {
    let t = agent[method]('/api/v1' + url).set('Origin', ORIGIN).set('Accept-Language', 'en');
    if (method !== 'get') t = t.send(body ?? {});
    const res = await t;
    if (res.status >= 300) throw new Error(`${method.toUpperCase()} ${url} -> ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };
  return {
    upload: async (u: string, file: Buffer) => {
      const res = await agent.put('/api/v1' + u).set('Origin', ORIGIN).attach('image', file, { filename: 'pack.png', contentType: 'image/png' });
      if (res.status >= 300) throw new Error(`PUT ${u} -> ${res.status} ${JSON.stringify(res.body)}`);
      return res.body as Body;
    },
    get: (u: string) => send('get', u),
    post: (u: string, b?: object) => send('post', u, b),
    patch: (u: string, b?: object) => send('patch', u, b),
    put: (u: string, b?: object) => send('put', u, b),
  };
}
type Client = ReturnType<typeof client>;

async function firstLogin(phone: string, temporaryPassword: string): Promise<Client> {
  const c = client();
  await c.post('/auth/login', { loginCode: LOGIN_CODE, phone, password: temporaryPassword });
  await c.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: PASSWORD });
  return c;
}

const accounts: Array<[string, string, string]> = [];

// Short made-up barcodes from 1001, easy to type when there is no scanner. No real product has them.
let barcodes = 1000;
const nextBarcode = () => String(++barcodes);

async function addBarcodes() {
  const w = await ownerDb.selectFrom('wholesalers').select('id').where('login_code', '=', LOGIN_CODE).executeTakeFirstOrThrow();
  const rows = await ownerDb.selectFrom('products').select(['id', 'name_en', 'search_text', 'barcode']).where('wholesaler_id', '=', w.id).orderBy('created_at').orderBy('id').execute();
  const used = new Set(rows.map((r) => r.barcode));
  for (const r of rows.filter((x) => !x.barcode)) {
    let barcode = nextBarcode();
    while (used.has(barcode)) barcode = nextBarcode();
    await ownerDb.updateTable('products').set({ barcode, search_text: `${r.search_text} ${barcode}` }).where('id', '=', r.id).execute();
    console.log(barcode, r.name_en);
  }
}

async function main() {
  if (process.argv.includes('--barcodes')) return addBarcodes();
  const ownerPhone = '01000000001';
  const w = await createWholesaler(ownerDb, { name: 'Al Nour Pharma', loginCode: LOGIN_CODE, ownerName: 'Ahmed Elnagar', ownerPhone });
  const owner = await firstLogin(ownerPhone, w.temporaryPassword);
  accounts.push(['Owner', 'Ahmed Elnagar', ownerPhone]);

  // Open every day, so the demo works at any hour
  await owner.put('/settings/working-hours', { days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, opensAt: '00:00', closesAt: '23:59' })) });

  // Employees
  async function employee(name: string, phone: string, boxes: string[], label: string) {
    const r = await owner.post('/employees', { name, phone, boxes });
    accounts.push([label, name, phone]);
    return { c: await firstLogin(phone, r.temporaryPassword), id: r.employee.userId as string };
  }
  const keeper = (await employee('Mahmoud Saad', '01000000002', ['orders', 'preparation', 'stock', 'suppliers', 'returns'], 'Warehouse')).c;
  const sales = (await employee('Mona Adel', '01000000003', ['selling'], 'Sales')).c;
  const accountant = (await employee('Hany Fouad', '01000000004', ['money'], 'Accountant')).c;
  await employee('Karim Nabil', '01000000005', ['delivery_planning'], 'Delivery planning');
  const driver = await employee('Youssef Ali', '01000000006', ['my_deliveries'], 'Delivery');
  const driver2 = await employee('Omar Tarek', '01000000007', ['my_deliveries'], 'Delivery');

  // Customers (pharmacies and shops)
  const shops = [
    ['El Shifa Pharmacy', 'Dr. Sara Hassan', '01100000001', '12 El Tahrir St, Dokki, Giza', true],
    ['Al Amal Pharmacy', 'Dr. Mostafa Gamal', '01100000002', '5 Abbas El Akkad, Nasr City, Cairo', true],
    ['Roshdy Pharmacy', 'Dr. Nadia Roshdy', '01100000003', '33 Syria St, Roshdy, Alexandria', false],
    ['Beauty Corner', 'Ms. Laila Samir', '01100000004', '8 Mall of Arabia, 6th of October', false],
    ['Dawaa Pharmacy', 'Dr. Tamer Wagdy', '01100000005', '21 El Haram St, Giza', false],
  ] as const;
  const customers: Array<{ id: string; c: Client }> = [];
  for (const [businessName, contactPerson, phone, address, credit] of shops) {
    const r = await owner.post('/customers', { businessName, contactPerson, phone, address });
    if (credit) await owner.patch(`/customers/${r.customer.id}/credit`, { creditAllowed: true, creditDays: 30 });
    customers.push({ id: r.customer.id, c: await firstLogin(r.firstLogin.phone, r.firstLogin.temporaryPassword) });
    accounts.push(['Customer', businessName, phone]);
  }

  // Lists
  const brand = async (nameEn: string, nameAr: string) => (await keeper.post('/brands', { nameAr, nameEn })).id as string;
  const category = async (nameEn: string, nameAr: string, appliesTo: string) => (await keeper.post('/categories', { nameAr, nameEn, appliesTo })).id as string;
  const form = async (nameEn: string, nameAr: string) => (await keeper.post('/dosage-forms', { nameAr, nameEn })).id as string;
  const B = {
    gsk: await brand('GSK', 'جي إس كيه'),
    pharco: await brand('Pharco', 'فاركو'),
    eva: await brand('Eva Pharma', 'إيفا فارما'),
    novartis: await brand('Novartis', 'نوفارتس'),
    bioderma: await brand('Bioderma', 'بيوديرما'),
    cerave: await brand('CeraVe', 'سيرافي'),
  };
  const C = {
    pain: await category('Pain relief', 'مسكنات', 'medicine'),
    antibiotic: await category('Antibiotics', 'مضادات حيوية', 'medicine'),
    cold: await category('Cold and flu', 'البرد والإنفلونزا', 'medicine'),
    vitamins: await category('Vitamins', 'فيتامينات', 'medicine'),
    skin: await category('Skin care', 'العناية بالبشرة', 'cosmetic'),
    hair: await category('Hair care', 'العناية بالشعر', 'cosmetic'),
  };
  const F = { tab: await form('Tablets', 'أقراص'), syrup: await form('Syrup', 'شراب'), caps: await form('Capsules', 'كبسولات'), gel: await form('Gel', 'جل') };

  type P = { id: string; cost: string };
  async function med(nameEn: string, nameAr: string, brandId: string, categoryId: string, dosageFormId: string, activeIngredient: string, strength: string, packSize: string, cost: string, sell: string, pub: string, storage = 'room'): Promise<P> {
    const r = await keeper.post('/products', {
      productType: 'medicine', nameEn, nameAr, brandId, categoryId, unit: 'box', packSize, costPrice: cost, sellingPrice: sell, trackBatches: true, barcode: nextBarcode(),
      medicine: { activeIngredient, strength, dosageFormId, storage, publicPrice: pub },
    });
    return { id: r.id, cost };
  }
  async function cos(nameEn: string, nameAr: string, brandId: string, categoryId: string, packSize: string, cost: string, sell: string): Promise<P> {
    const r = await keeper.post('/products', { productType: 'cosmetic', nameEn, nameAr, brandId, categoryId, unit: 'piece', packSize, costPrice: cost, sellingPrice: sell, trackBatches: false, barcode: nextBarcode(), cosmetic: {} });
    return { id: r.id, cost };
  }
  const p = {
    panadol: await med('Panadol Extra', 'بنادول إكسترا', B.gsk, C.pain, F.tab, 'Paracetamol + Caffeine', '500/65 mg', '24 tablets', '38.00', '45.00', '52.00'),
    augmentin: await med('Augmentin 1 g', 'أوجمنتين ١ جم', B.gsk, C.antibiotic, F.tab, 'Amoxicillin + Clavulanic acid', '875/125 mg', '14 tablets', '96.00', '110.00', '125.00'),
    cataflam: await med('Cataflam 50 mg', 'كتافلام ٥٠ مجم', B.novartis, C.pain, F.tab, 'Diclofenac potassium', '50 mg', '20 tablets', '44.00', '52.00', '61.00'),
    voltaren: await med('Voltaren Emulgel', 'فولتارين إيمولجيل', B.novartis, C.pain, F.gel, 'Diclofenac', '1%', '50 g tube', '58.00', '68.00', '78.00'),
    congestal: await med('Congestal', 'كونجستال', B.pharco, C.cold, F.tab, 'Paracetamol + Pseudoephedrine', '650 mg', '20 tablets', '22.00', '27.00', '32.00'),
    antinal: await med('Antinal 200 mg', 'أنتينال ٢٠٠ مجم', B.pharco, C.antibiotic, F.caps, 'Nifuroxazide', '200 mg', '12 capsules', '26.00', '31.00', '36.00'),
    vitc: await med('Vitamin C 1000', 'فيتامين سي ١٠٠٠', B.eva, C.vitamins, F.tab, 'Ascorbic acid', '1000 mg', '20 effervescent', '41.00', '49.00', '57.00'),
    coughSyrup: await med('Eva Cough Syrup', 'شراب إيفا للكحة', B.eva, C.cold, F.syrup, 'Guaifenesin', '100 mg/5 ml', '120 ml', '29.00', '35.00', '40.00'),
    insulin: await med('Mixtard 30 Penfill', 'ميكستارد ٣٠ بنفيل', B.novartis, C.vitamins, F.syrup, 'Human insulin', '100 IU/ml', '5 cartridges', '320.00', '355.00', '390.00', 'fridge'),
    sensibio: await cos('Sensibio H2O 250 ml', 'سنسيبيو H2O ٢٥٠ مل', B.bioderma, C.skin, '250 ml', '310.00', '365.00'),
    cerave: await cos('CeraVe Moisturising Cream', 'كريم سيرافي المرطب', B.cerave, C.skin, '340 g', '540.00', '620.00'),
    evaHair: await cos('Eva Hair Cream', 'كريم شعر إيفا', B.eva, C.hair, '150 ml', '48.00', '60.00'),
  };

  // Demo photos: a drawn box in the brand's colour with the product's name. Not real pack photos.
  const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
  async function packImage(title: string, sub: string, colour: string, cold = false) {
    const words = title.split(' ');
    const line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
    const line2 = words.slice(Math.ceil(words.length / 2)).join(' ');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e8eefc"/></linearGradient>
      <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colour}"/><stop offset="1" stop-color="${colour}" stop-opacity="0.75"/></linearGradient></defs>
      <rect width="800" height="800" fill="url(#g)"/>
      <ellipse cx="400" cy="690" rx="250" ry="34" fill="#0f172a" opacity="0.08"/>
      <path d="M190 250 L520 200 L620 260 L290 310 Z" fill="${colour}" opacity="0.55"/>
      <path d="M290 310 L620 260 L620 610 L290 660 Z" fill="${colour}" opacity="0.7"/>
      <path d="M190 250 L290 310 L290 660 L190 600 Z" fill="url(#b)"/>
      <rect x="205" y="330" width="70" height="8" rx="4" fill="#fff" opacity="0.6"/>
      <g transform="translate(455 455) skewY(-8.6)" font-family="Arial, Helvetica, sans-serif" fill="#fff" text-anchor="middle">
        <text y="-40" font-size="46" font-weight="700">${esc(line1)}</text>
        <text y="16" font-size="46" font-weight="700">${esc(line2)}</text>
        <text y="80" font-size="28" opacity="0.9">${esc(sub)}</text>
      </g>
      ${cold ? '<circle cx="660" cy="150" r="54" fill="#0ea5e9"/><text x="660" y="168" font-size="52" text-anchor="middle" fill="#fff">❄</text>' : ''}
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
  }
  const looks: Array<[P, string, string, string, boolean?]> = [
    [p.panadol, 'Panadol Extra', '24 tablets', '#e11d48'],
    [p.augmentin, 'Augmentin 1 g', '14 tablets', '#2563eb'],
    [p.cataflam, 'Cataflam 50', '20 tablets', '#ea580c'],
    [p.voltaren, 'Voltaren Emulgel', '50 g', '#0d9488'],
    [p.congestal, 'Congestal', '20 tablets', '#7c3aed'],
    [p.antinal, 'Antinal 200', '12 capsules', '#16a34a'],
    [p.vitc, 'Vitamin C 1000', 'Effervescent', '#f59e0b'],
    [p.coughSyrup, 'Eva Cough Syrup', '120 ml', '#0891b2'],
    [p.insulin, 'Mixtard 30', 'Penfill', '#1d4ed8', true],
    [p.sensibio, 'Sensibio H2O', '250 ml', '#db2777'],
    [p.cerave, 'CeraVe Cream', '340 g', '#0369a1'],
    [p.evaHair, 'Eva Hair Cream', '150 ml', '#9333ea'],
  ];
  for (const [pr, title, sub, colour, cold] of looks) await keeper.upload(`/products/${pr.id}/image`, await packImage(title, sub, colour, cold));

  // Suppliers and goods received
  const pharcoSup = (await keeper.post('/suppliers', { name: 'Pharco Distribution', contactPerson: 'Mr. Adel Ramzy', phone: '0223456789' })).id;
  const unitedSup = (await keeper.post('/suppliers', { name: 'United Company for Pharmacists', contactPerson: 'Mr. Hossam Zaki', phone: '0227654321' })).id;
  const beautySup = (await keeper.post('/suppliers', { name: 'Delta Beauty Imports', contactPerson: 'Ms. Rania Fathy', phone: '0235551234' })).id;

  const soon = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10); // within the near-expiry period
  async function receipt(supplierId: string, invoiceNo: string, day: string, lines: Array<[P, number, string?, string?]>) {
    const d = await keeper.post('/receipts', { supplierId });
    await keeper.patch(`/receipts/${d.id}`, {
      supplierInvoiceNumber: invoiceNo,
      supplierInvoiceDate: day,
      lines: lines.map(([pr, quantity, batchNumber, expiryDate]) => ({ productId: pr.id, quantity, costPrice: pr.cost, ...(batchNumber ? { batchNumber, expiryDate } : {}) })),
    });
    await keeper.post(`/receipts/${d.id}/confirm`);
  }
  await receipt(pharcoSup, 'PH-24871', '2026-11-28', [
    [p.congestal, 400, 'CG2611', '2028-06-30'],
    [p.antinal, 250, 'AN2610', '2028-03-31'],
    [p.panadol, 300, 'PX2609', '2028-09-30'],
    [p.panadol, 60, 'PX2502', soon],
  ]);
  await receipt(unitedSup, 'UCP-90311', '2026-12-02', [
    [p.augmentin, 150, 'AG2611', '2028-01-31'],
    [p.cataflam, 200, 'CF2610', '2028-05-31'],
    [p.voltaren, 120, 'VE2609', '2027-12-31'],
    [p.coughSyrup, 90, 'EC2611', '2027-11-30'],
    [p.insulin, 6, 'MX2611', '2027-06-30'],
  ]);
  await receipt(beautySup, 'DBI-5520', '2026-12-05', [
    [p.sensibio, 40],
    [p.cerave, 25],
    [p.evaHair, 120],
  ]);
  // Vitamin C is never received, so the dashboard shows it as out of stock

  await accountant.post('/supplier-payments', { supplierId: pharcoSup, amount: '15000.00', method: 'bank_transfer', paidOn: '2026-12-03', reference: 'CIB-77812' });

  // Offers
  await owner.post('/offers', { offerType: 'bonus', productId: p.panadol.id, buyQuantity: 10, freeQuantity: 1 });
  await owner.post('/offers', { offerType: 'discount', productId: p.sensibio.id, discountPercent: '10' });

  // Orders in every state
  const order = (cust: number, lines: Array<[P, number]>, paymentChoice = 'on_arrival', notes?: string) =>
    customers[cust]!.c.post('/orders', { paymentChoice, lines: lines.map(([pr, quantity]) => ({ productId: pr.id, quantity })), ...(notes ? { notes } : {}) });
  async function prepare(id: string) {
    await keeper.post(`/orders/${id}/accept`);
    const v = await keeper.post(`/orders/${id}/start-preparing`);
    for (const l of v.lines) await keeper.put(`/orders/${id}/lines/${l.orderLineId}/picks`, { picks: l.recommended });
    await keeper.post(`/orders/${id}/confirm-preparation`);
  }

  // Delivered and paid at the door, payment confirmed
  const o1 = await order(0, [[p.panadol, 20], [p.congestal, 30], [p.voltaren, 6]]);
  // Delivered on credit, invoice later made overdue
  const o2 = await order(1, [[p.augmentin, 10], [p.cataflam, 12], [p.cerave, 4]], 'credit');
  // Delivered, cash recorded, waiting for the accountant
  const o3 = await order(2, [[p.antinal, 15], [p.coughSyrup, 10], [p.evaHair, 12]]);
  await prepare(o1.id);
  await prepare(o2.id);
  await prepare(o3.id);
  const trip1 = await owner.post('/trips', { deliveryPersonId: driver.id, orderIds: [o1.id, o2.id, o3.id] });
  const started = await driver.c.post(`/trips/${trip1.id}/start`);
  for (const stop of started.stops) await driver.c.post(`/trip-stops/${stop.id}/deliver`, {});
  const inv = async (orderId: string) => {
    const list = (await accountant.get('/invoices?limit=100')).items as Array<{ id: string }>;
    for (const i of list) {
      const full = await accountant.get(`/invoices/${i.id}`);
      if (full.orderId === orderId) return full;
    }
    throw new Error('no invoice for ' + orderId);
  };
  const stopOf = (orderId: string) => started.stops.find((s: Body) => s.orderId === orderId);
  const i1 = await inv(o1.id);
  await driver.c.post(`/trip-stops/${stopOf(o1.id).id}/payments`, { method: 'cash', amount: i1.remaining });
  const i3 = await inv(o3.id);
  await driver.c.post(`/trip-stops/${stopOf(o3.id).id}/payments`, { method: 'instapay', amount: i3.remaining, reference: 'IP-55120' });
  const waiting = (await accountant.get('/payments?status=waiting')).items as Body[];
  const first = waiting.find((x) => x.invoiceNumber === i1.invoiceNumber);
  if (first) await accountant.post(`/payments/${first.id}/confirm`);

  const i2 = await inv(o2.id);
  await withTenant(db, w.wholesalerId, (trx) => trx.updateTable('invoices').set({ invoice_date: '2026-10-20', due_date: '2026-11-19' }).where('id', '=', i2.id).execute());

  // A customer return to check
  const o1Full = await sales.get(`/orders/${o1.id}`);
  await sales.post('/returns', { orderId: o1.id, reason: 'damaged', lines: [{ orderLineId: o1Full.lines[1].id, quantity: 2 }] });

  // Out on the road now
  const o4 = await order(3, [[p.sensibio, 6], [p.evaHair, 24]]);
  const o5 = await order(4, [[p.panadol, 10], [p.cataflam, 5]]);
  await prepare(o4.id);
  await prepare(o5.id);
  const trip2 = await owner.post('/trips', { deliveryPersonId: driver2.id, orderIds: [o4.id, o5.id] });
  await driver2.c.post(`/trips/${trip2.id}/start`);

  // Ready for a trip
  const o6 = await order(0, [[p.coughSyrup, 20], [p.congestal, 20]]);
  await prepare(o6.id);

  // Being prepared / accepted
  const o7 = await order(1, [[p.augmentin, 5], [p.antinal, 10]], 'credit');
  await keeper.post(`/orders/${o7.id}/accept`);

  // Waiting for acceptance
  await order(2, [[p.panadol, 30], [p.voltaren, 4]], 'on_arrival', 'Please deliver before 2 pm');
  await order(3, [[p.cerave, 3], [p.sensibio, 4]]);
  await order(4, [[p.cataflam, 8], [p.coughSyrup, 6]]);

  console.log(`\nDemo wholesaler "Al Nour Pharma" is ready.\nLogin page: ${ORIGIN}/ar/login/${LOGIN_CODE}\nPassword for every account: ${PASSWORD}\n`);
  console.table(accounts.map(([role, name, phone]) => ({ role, name, phone })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.destroy();
    await ownerDb.destroy();
  });
