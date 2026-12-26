import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { client, setup } from './helpers';
import { EVERYONE, newWorld, routesOf, send, type Who, type World } from './world';

// Who may send which request (docs/technical/02-api-design.md, C-64).
// A new request that is missing here makes this test fail. Add one line, and decide who may use it.
//
// O owner · S sales · K stock manager · M delivery manager · A accountant · D delivery person · C customer
// "all" everyone who is logged in · "open" also without login
const ACCESS: Record<string, string> = {
  'POST /auth/login': 'open',
  'POST /auth/forgot-password': 'open',
  'POST /auth/logout': 'all',
  'POST /auth/change-password': 'all',
  'GET /me': 'all',

  'GET /settings': 'O',
  'PATCH /settings': 'O',
  'GET /settings/working-hours': 'all',
  'PUT /settings/working-hours': 'O',
  'GET /settings/closed-days': 'O',
  'POST /settings/closed-days': 'O',
  'DELETE /settings/closed-days/:id': 'O',
  'GET /open-status': 'all',

  'GET /employees': 'O',
  'POST /employees': 'O',
  'GET /employees/:id': 'O',
  'PATCH /employees/:id': 'O',
  'POST /employees/:id/activate': 'O',
  'POST /employees/:id/deactivate': 'O',
  'POST /employees/:id/reset-password': 'O',

  'GET /customers': 'O S A M',
  'POST /customers': 'O S',
  'GET /customers/:id': 'O S A',
  'PATCH /customers/:id': 'O S',
  'PATCH /customers/:id/credit': 'O',
  'POST /customers/:id/activate': 'O',
  'POST /customers/:id/deactivate': 'O',
  'POST /customers/:id/reset-password': 'O S',
  'GET /customers/:id/statement': 'O S A',
  'GET /customer-balances': 'O S A',
  'GET /password-reset-requests': 'O S',
  'GET /my/profile': 'C',
  'GET /my/statement': 'C',

  'GET /categories': 'all',
  'POST /categories': 'O K',
  'PATCH /categories/:id': 'O K',
  'GET /brands': 'all',
  'POST /brands': 'O K',
  'PATCH /brands/:id': 'O K',
  'GET /dosage-forms': 'all',
  'POST /dosage-forms': 'O K',
  'PATCH /dosage-forms/:id': 'O K',
  'GET /extra-fields': 'O K',
  'POST /extra-fields': 'O',
  'PATCH /extra-fields/:id': 'O',

  'GET /products': 'all',
  'GET /products/:id': 'all',
  'POST /products': 'O K',
  'PATCH /products/:id': 'O K',
  'PUT /products/:id/image': 'O K',
  'DELETE /products/:id/image': 'O K',
  'GET /product-suggestions': 'O K',
  'PATCH /products/:id/price': 'O',
  'POST /products/:id/activate': 'O K',
  'POST /products/:id/deactivate': 'O K',
  'GET /products/:id/price-history': 'O K A',
  'GET /products/:id/batches': 'O K',
  'GET /products/:id/movements': 'O K',
  'GET /products/export': 'O K',
  'POST /products/import': 'O K',
  'POST /products/import/preview': 'O K',
  'GET /offers': 'all',
  'POST /offers': 'O',
  'POST /offers/:id/stop': 'O',

  'POST /stock/adjustments': 'O K',
  'POST /stock/damaged': 'O K',
  'GET /stock/near-expiry': 'O K',

  'GET /suppliers': 'O K A',
  'GET /suppliers/:id': 'O K A',
  'POST /suppliers': 'O K',
  'PATCH /suppliers/:id': 'O K',
  'GET /receipts': 'O K A',
  'GET /receipts/:id': 'O K A',
  'POST /receipts': 'O K',
  'PATCH /receipts/:id': 'O K',
  'POST /receipts/:id/confirm': 'O K',
  'POST /receipts/:id/read-invoice': 'O K',
  'GET /supplier-returns': 'O K A',
  'GET /supplier-returns/:id': 'O K A',
  'POST /supplier-returns': 'O K',
  'POST /supplier-returns/:id/approve': 'O',
  'POST /supplier-returns/:id/reject': 'O',
  'POST /supplier-payments': 'O A',
  'POST /supplier-payments/:id/cancel': 'O A',

  'GET /orders': 'O S K M A C',
  'GET /orders/:id': 'O S K M A C',
  'POST /orders': 'C S O',
  'POST /orders/preview': 'C S O',
  'POST /orders/:id/accept': 'O K',
  'POST /orders/:id/reject': 'O K',
  'POST /orders/:id/answer': 'C',
  'POST /orders/:id/cancel': 'O K C',
  'POST /orders/:id/start-preparing': 'O K',
  'GET /orders/:id/preparation': 'O K',
  'PUT /orders/:id/lines/:lineId/picks': 'O K',
  'POST /orders/:id/lines/:lineId/reduce': 'O K',
  'POST /orders/:id/confirm-preparation': 'O K',
  'POST /orders/:id/release-preparing': 'O K',

  'GET /ready-orders': 'O M',
  'GET /delivery-people': 'O M',
  'GET /trips': 'O M A',
  'GET /trips/:id': 'O M A D',
  'POST /trips': 'O M',
  'PATCH /trips/:id': 'O M',
  'DELETE /trips/:id': 'O M',
  'GET /my/trips': 'O D',
  'POST /trips/:id/start': 'O D',
  'PATCH /trips/:id/stop-order': 'O D',
  'POST /trips/:id/cash-handover': 'O A',
  'POST /trip-stops/:id/deliver': 'O D',
  'POST /trip-stops/:id/fail': 'O D',
  'POST /trip-stops/:id/payments': 'O D',
  'POST /trip-stops/:id/goods-back': 'O K',
  'POST /trip-stops/:id/paper-received': 'O M',
  'GET /trip-stops/goods-to-return': 'O K M',
  'GET /trip-stops/missing-papers': 'O M',

  'GET /invoices': 'O A S C',
  'GET /invoices/:id': 'O A S C',
  'GET /payments': 'O A C',
  'POST /payments': 'O A',
  'POST /payments/:id/confirm': 'O A',
  'POST /payments/:id/reject': 'O A',
  'POST /payments/:id/cancel': 'O A',

  'GET /returns': 'O S K A C',
  'GET /returns/:id': 'O S K A C',
  'POST /returns': 'O S K',
  'POST /returns/:id/check': 'O K',
  'POST /returns/:id/cancel': 'O S K',
  'POST /returns/:id/left-over': 'O A',
  'POST /returns/:id/refund': 'O A',

  'GET /dashboard': 'O S K M A D',
  'GET /activity': 'O',
  'GET /reports/sales': 'O',
  'GET /reports/stock-value': 'O K',
  'GET /notifications': 'all',
  'POST /notifications/:id/read': 'all',
  'POST /notifications/read-all': 'all',

  'POST /shortage-lists/match': 'C S O',
  'POST /shortage-lists/match-image': 'C S O',
  'POST /shortage-lists/confirm': 'C S O',
  'GET /ai/status': 'C O S K',
  'GET /ai/usage': 'O',
};
const LETTER: Record<Who, string> = { owner: 'O', sales: 'S', stock_manager: 'K', delivery_manager: 'M', accountant: 'A', delivery: 'D', customer: 'C' };

const { db, ownerDb, app } = setup();
afterAll(async () => {
  await db.destroy();
  await ownerDb.destroy();
});
let w: World;
beforeAll(async () => {
  w = await newWorld(ownerDb, app);
});

const routes = routesOf(app).filter((r) => r.path !== '/health');
const key = (r: { method: string; path: string }) => `${r.method} ${r.path}`;
// An id that does not exist: a person who is allowed gets "not found", and nothing changes
const fill = (path: string) => path.replace(/:\w+/g, () => randomUUID());

describe('who may send which request (C-64)', () => {
  it('every request of the server is in the list above, and nothing else is', () => {
    expect(routes.map(key).sort()).toEqual(Object.keys(ACCESS).sort());
  });

  it('nothing works without login, except logging in', async () => {
    const wrong: string[] = [];
    for (const r of routes) {
      const { status } = await send(client(app), r, fill(r.path));
      if ((status === 401) === (ACCESS[key(r)] === 'open')) wrong.push(`${key(r)}: ${status}`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(EVERYONE)('%s', async (who) => {
    const wrong: string[] = [];
    for (const r of routes) {
      const access = ACCESS[key(r)]!;
      // Logging out would end the test, and login needs no person
      if (access === 'open' || r.path === '/auth/logout') continue;
      const allowed = access === 'all' || access.split(' ').includes(LETTER[who]);
      const { status } = await send(w.as[who], r, fill(r.path));
      if (status >= 500 || status === 401 || (status === 403) === allowed) wrong.push(`${key(r)}: ${status}, should be ${allowed ? 'allowed' : 'refused'}`);
    }
    expect(wrong).toEqual([]);
  });
});
