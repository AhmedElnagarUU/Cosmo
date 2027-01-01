import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BOXES, type Box } from '@cosmo/shared';
import { JOBS, client, firstLogin, setup, uniquePhone, type Client } from './helpers';
import { newWorld, routesOf, send } from './world';

// Who may send which request (docs/technical/02-api-design.md, C-64).
// A new request that is missing here makes this test fail. Add one line, and decide who may use it.
//
// The owner may send all of them, except those of the customer. Every other word is a box, and one box is enough.
// "owner" only the owner · "all" everyone who is logged in · "open" also without login
const ACCESS: Record<string, string> = {
  'POST /auth/login': 'open',
  'POST /auth/forgot-password': 'open',
  'POST /auth/logout': 'all',
  'POST /auth/change-password': 'all',
  'GET /me': 'all',

  'GET /settings': 'owner',
  'PATCH /settings': 'owner',
  'GET /settings/working-hours': 'all',
  'PUT /settings/working-hours': 'owner',
  'GET /settings/closed-days': 'owner',
  'POST /settings/closed-days': 'owner',
  'DELETE /settings/closed-days/:id': 'owner',
  'GET /open-status': 'all',

  'GET /employees': 'owner',
  'POST /employees': 'owner',
  'GET /employees/:id': 'owner',
  'PATCH /employees/:id': 'owner',
  'POST /employees/:id/activate': 'owner',
  'POST /employees/:id/deactivate': 'owner',
  'POST /employees/:id/reset-password': 'owner',

  'GET /customers': 'selling money delivery_planning',
  'POST /customers': 'selling',
  'GET /customers/:id': 'selling money',
  'PATCH /customers/:id': 'selling',
  'PATCH /customers/:id/credit': 'owner',
  'POST /customers/:id/activate': 'owner',
  'POST /customers/:id/deactivate': 'owner',
  'POST /customers/:id/reset-password': 'selling',
  'GET /customers/:id/statement': 'selling money',
  'GET /customers/:id/old-debt': 'selling money',
  'POST /customers/:id/old-debt': 'money',
  'POST /customers/:id/old-debt/cancel': 'money',
  'GET /customer-balances': 'selling money reports',
  'GET /password-reset-requests': 'selling',
  'GET /my/profile': 'customer',
  'GET /my/statement': 'customer',

  'GET /categories': 'all',
  'POST /categories': 'stock',
  'PATCH /categories/:id': 'stock',
  'GET /brands': 'all',
  'POST /brands': 'stock',
  'PATCH /brands/:id': 'stock',
  'GET /dosage-forms': 'all',
  'POST /dosage-forms': 'stock',
  'PATCH /dosage-forms/:id': 'stock',

  'GET /products': 'all',
  'GET /products/:id': 'all',
  'POST /products': 'stock',
  'PATCH /products/:id': 'stock',
  'PUT /products/:id/image': 'stock',
  'DELETE /products/:id/image': 'stock',
  'GET /product-suggestions': 'stock',
  'PATCH /products/:id/price': 'owner',
  'POST /products/:id/activate': 'stock',
  'POST /products/:id/deactivate': 'stock',
  'GET /products/:id/price-history': 'stock suppliers money',
  'GET /products/:id/batches': 'stock suppliers',
  'GET /products/:id/movements': 'stock',
  'GET /products/export': 'stock',
  'POST /products/import': 'stock',
  'POST /products/import/preview': 'stock',
  'GET /offers': 'all',
  'POST /offers': 'owner',
  'POST /offers/:id/stop': 'owner',

  'POST /stock/adjustments': 'stock',
  'POST /stock/damaged': 'stock',
  'GET /stock/near-expiry': 'stock reports',

  'GET /suppliers': 'suppliers money reports',
  'GET /suppliers/:id': 'suppliers money',
  'POST /suppliers': 'suppliers',
  'PATCH /suppliers/:id': 'suppliers',
  'POST /suppliers/:id/old-debt': 'money',
  'POST /suppliers/:id/old-debt/cancel': 'money',
  'GET /receipts': 'suppliers money',
  'GET /receipts/:id': 'suppliers money',
  'POST /receipts': 'suppliers',
  'PATCH /receipts/:id': 'suppliers',
  'POST /receipts/:id/confirm': 'suppliers',
  'POST /receipts/:id/read-invoice': 'suppliers',
  'GET /supplier-returns': 'suppliers money',
  'GET /supplier-returns/:id': 'suppliers money',
  'POST /supplier-returns': 'suppliers',
  'POST /supplier-payments': 'money',
  'POST /supplier-payments/:id/cancel': 'money',

  'GET /orders': 'selling orders preparation delivery_planning returns money customer',
  'GET /orders/:id': 'selling orders preparation delivery_planning returns money customer',
  'POST /orders': 'selling customer',
  'POST /orders/preview': 'selling customer',
  'POST /orders/:id/accept': 'orders',
  'POST /orders/:id/reject': 'orders',
  'POST /orders/:id/answer': 'customer',
  'POST /orders/:id/cancel': 'orders customer',
  'POST /orders/:id/start-preparing': 'preparation',
  'POST /orders/:id/problems': 'preparation',
  'POST /orders/:id/problems/solve': 'orders',
  'GET /orders/:id/preparation': 'preparation',
  'PUT /orders/:id/lines/:lineId/picks': 'preparation',
  'POST /orders/:id/lines/:lineId/reduce': 'preparation',
  'POST /orders/:id/confirm-preparation': 'preparation',
  'POST /orders/:id/release-preparing': 'preparation',

  'GET /ready-orders': 'delivery_planning',
  'GET /delivery-people': 'delivery_planning',
  'GET /trips': 'delivery_planning money',
  'GET /trips/:id': 'delivery_planning money my_deliveries',
  'POST /trips': 'delivery_planning',
  'PATCH /trips/:id': 'delivery_planning',
  'DELETE /trips/:id': 'delivery_planning',
  'GET /my/trips': 'my_deliveries',
  'POST /trips/:id/start': 'my_deliveries',
  'PATCH /trips/:id/stop-order': 'my_deliveries',
  'POST /trips/:id/cash-handover': 'money',
  'POST /trip-stops/:id/deliver': 'my_deliveries',
  'POST /trip-stops/:id/fail': 'my_deliveries',
  'POST /trip-stops/:id/payments': 'my_deliveries',
  'POST /trip-stops/:id/goods-back': 'returns',
  'GET /trip-stops/goods-to-return': 'returns delivery_planning',

  'GET /invoices': 'selling money customer',
  'GET /invoices/:id': 'selling money customer',
  'GET /invoices/:id/pdf': 'selling money customer',
  'GET /payments': 'money customer',
  'POST /payments': 'money',
  'POST /payments/:id/confirm': 'money',
  'POST /payments/:id/reject': 'money',
  'POST /payments/:id/cancel': 'money',

  'GET /returns': 'selling returns money customer',
  'GET /returns/:id': 'selling returns money customer',
  'POST /returns': 'selling returns',
  'POST /returns/:id/check': 'returns',
  'POST /returns/:id/cancel': 'selling returns',
  'POST /returns/:id/left-over': 'money',
  'POST /returns/:id/refund': 'money',

  'GET /dashboard': 'selling orders preparation delivery_planning my_deliveries stock suppliers returns money reports activity',
  'GET /activity': 'activity',
  'GET /reports/sales': 'reports',
  'GET /reports/stock-value': 'stock reports',
  'GET /notifications': 'all',
  'POST /notifications/:id/read': 'all',
  'POST /notifications/read-all': 'all',

  'POST /shortage-lists/match': 'selling customer',
  'POST /shortage-lists/match-image': 'selling customer',
  'POST /shortage-lists/match-voice': 'selling customer',
  'POST /shortage-lists/confirm': 'selling customer',
  'GET /ai/status': 'selling suppliers customer',
};
// What the five job roles could send before boxes (S sales, K stock manager, M delivery manager, A accountant,
// D delivery person). Everyone got boxes from their role, so nothing here may be lost.
const BEFORE_BOXES: Record<string, string> = {
  'GET /customers': 'S A M',
  'POST /customers': 'S',
  'GET /customers/:id': 'S A',
  'PATCH /customers/:id': 'S',
  'POST /customers/:id/reset-password': 'S',
  'GET /customers/:id/statement': 'S A',
  'GET /customer-balances': 'S A',
  'GET /password-reset-requests': 'S',
  'POST /categories': 'K',
  'PATCH /categories/:id': 'K',
  'POST /brands': 'K',
  'PATCH /brands/:id': 'K',
  'POST /dosage-forms': 'K',
  'PATCH /dosage-forms/:id': 'K',
  'POST /products': 'K',
  'PATCH /products/:id': 'K',
  'PUT /products/:id/image': 'K',
  'DELETE /products/:id/image': 'K',
  'GET /product-suggestions': 'K',
  'POST /products/:id/activate': 'K',
  'POST /products/:id/deactivate': 'K',
  'GET /products/:id/price-history': 'K A',
  'GET /products/:id/batches': 'K',
  'GET /products/:id/movements': 'K',
  'GET /products/export': 'K',
  'POST /products/import': 'K',
  'POST /products/import/preview': 'K',
  'POST /stock/adjustments': 'K',
  'POST /stock/damaged': 'K',
  'GET /stock/near-expiry': 'K',
  'GET /suppliers': 'K A',
  'GET /suppliers/:id': 'K A',
  'POST /suppliers': 'K',
  'PATCH /suppliers/:id': 'K',
  'GET /receipts': 'K A',
  'GET /receipts/:id': 'K A',
  'POST /receipts': 'K',
  'PATCH /receipts/:id': 'K',
  'POST /receipts/:id/confirm': 'K',
  'POST /receipts/:id/read-invoice': 'K',
  'GET /supplier-returns': 'K A',
  'GET /supplier-returns/:id': 'K A',
  'POST /supplier-returns': 'K',
  'POST /supplier-payments': 'A',
  'POST /supplier-payments/:id/cancel': 'A',
  'GET /orders': 'S K M A',
  'GET /orders/:id': 'S K M A',
  'POST /orders': 'S',
  'POST /orders/preview': 'S',
  'POST /orders/:id/accept': 'K',
  'POST /orders/:id/reject': 'K',
  'POST /orders/:id/cancel': 'K',
  'POST /orders/:id/start-preparing': 'K',
  'GET /orders/:id/preparation': 'K',
  'PUT /orders/:id/lines/:lineId/picks': 'K',
  'POST /orders/:id/lines/:lineId/reduce': 'K',
  'POST /orders/:id/confirm-preparation': 'K',
  'POST /orders/:id/release-preparing': 'K',
  'GET /ready-orders': 'M',
  'GET /delivery-people': 'M',
  'GET /trips': 'M A',
  'GET /trips/:id': 'M A D',
  'POST /trips': 'M',
  'PATCH /trips/:id': 'M',
  'DELETE /trips/:id': 'M',
  'GET /my/trips': 'D',
  'POST /trips/:id/start': 'D',
  'PATCH /trips/:id/stop-order': 'D',
  'POST /trips/:id/cash-handover': 'A',
  'POST /trip-stops/:id/deliver': 'D',
  'POST /trip-stops/:id/fail': 'D',
  'POST /trip-stops/:id/payments': 'D',
  'POST /trip-stops/:id/goods-back': 'K',
  'GET /trip-stops/goods-to-return': 'K M',
  'GET /invoices': 'A S',
  'GET /invoices/:id': 'A S',
  'GET /payments': 'A',
  'POST /payments': 'A',
  'POST /payments/:id/confirm': 'A',
  'POST /payments/:id/reject': 'A',
  'POST /payments/:id/cancel': 'A',
  'GET /returns': 'S K A',
  'GET /returns/:id': 'S K A',
  'POST /returns': 'S K',
  'POST /returns/:id/check': 'K',
  'POST /returns/:id/cancel': 'S K',
  'POST /returns/:id/left-over': 'A',
  'POST /returns/:id/refund': 'A',
  'GET /dashboard': 'S K M A D',
  'GET /reports/stock-value': 'K',
  'POST /shortage-lists/match': 'S',
  'POST /shortage-lists/match-image': 'S',
  'POST /shortage-lists/match-voice': 'S',
  'POST /shortage-lists/confirm': 'S',
  'GET /ai/status': 'S K',
};
const JOB_OF: Record<string, Box[]> = { S: JOBS.sales, K: JOBS.stock_manager, M: JOBS.delivery_manager, A: JOBS.accountant, D: JOBS.delivery };

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});
// The owner, a customer, and one person for each box
const PEOPLE = ['owner', 'customer', ...BOXES] as const;
const as = {} as Record<(typeof PEOPLE)[number], Client>;
beforeAll(async () => {
  const w = await newWorld(ownerDb, app);
  as.owner = w.as.owner;
  as.customer = w.as.customer;
  for (const box of BOXES) {
    const phone = uniquePhone();
    const r = (await w.owner.post('/api/v1/employees', { name: `${box} ${phone}`, phone, boxes: [box] }).expect(201)).body;
    as[box] = await firstLogin(app, w.loginCode, phone, r.temporaryPassword);
  }
});

const routes = routesOf(app).filter((r) => r.path !== '/health');
const key = (r: { method: string; path: string }) => `${r.method} ${r.path}`;
// An id that does not exist: a person who is allowed gets "not found", and nothing changes
const fill = (path: string) => path.replace(/:\w+/g, () => randomUUID());

describe('who may send which request (C-64)', () => {
  it('every request of the server is in the list above, and nothing else is', () => {
    expect(routes.map(key).sort()).toEqual(Object.keys(ACCESS).sort());
  });

  it('nobody lost anything when boxes replaced the job roles', () => {
    const lost: string[] = [];
    for (const [request, jobs] of Object.entries(BEFORE_BOXES))
      for (const job of jobs.split(' ')) if (!JOB_OF[job]!.some((box) => ACCESS[request]!.split(' ').includes(box))) lost.push(`${request}: ${job}`);
    expect(lost).toEqual([]);
  });

  it('nothing works without login, except logging in', async () => {
    const wrong: string[] = [];
    for (const r of routes) {
      const { status } = await send(client(app), r, fill(r.path));
      if ((status === 401) === (ACCESS[key(r)] === 'open')) wrong.push(`${key(r)}: ${status}`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(PEOPLE)('%s', async (who) => {
    const wrong: string[] = [];
    for (const r of routes) {
      const access = ACCESS[key(r)]!;
      // Logging out would end the test, and login needs no person
      if (access === 'open' || r.path === '/auth/logout') continue;
      const allowed = access === 'all' || access.split(' ').includes(who) || (who === 'owner' && access !== 'customer');
      const { status } = await send(as[who], r, fill(r.path));
      if (status >= 500 || status === 401 || (status === 403) === allowed) wrong.push(`${key(r)}: ${status}, should be ${allowed ? 'allowed' : 'refused'}`);
    }
    expect(wrong).toEqual([]);
  });
});
