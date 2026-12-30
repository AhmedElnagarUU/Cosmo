import { test as base, expect, type Browser, type Page } from '@playwright/test';
import ar from '../../web/messages/ar.json' with { type: 'json' };
import en from '../../web/messages/en.json' with { type: 'json' };
import { createDb, type Db } from '../../api/src/core/db';
import { NEW_PASSWORD, firstLogin, uniquePhone } from '../../api/tests/helpers';
import { busyWorld, newWorld, type Box, type Who, type World } from '../../api/tests/world';

export { expect, type Page };
export const API = 'http://localhost:4000';
export const WEB = 'http://localhost:3000';
export const PASSWORD = NEW_PASSWORD;
// The texts of the app, so a changed text does not break a test
export const texts = { ar, en };
// A text with a value in it: fill(ar.orders.lines, { n: 3 })
export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));

// Problems that a person may not see, but that are always a mistake
export function watch(page: Page) {
  const problems: string[] = [];
  const where = () => new URL(page.url()).pathname;
  page.on('pageerror', (e) => problems.push(`${where()}: ${e.message}`));
  page.on('console', (m) => {
    // Refused requests are checked below, with their address
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(`${where()}: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${where()}: ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  return problems;
}

// Opens a new browser that is already logged in. The login screen itself is tested in login.spec.ts.
export async function loggedIn(browser: Browser, w: World, who: Who | { phone: string }, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext(options);
  const r = await context.request.post(`${WEB}/api/v1/auth/login`, { headers: { Origin: WEB }, data: { loginCode: w.loginCode, phone: typeof who === 'string' ? w.phones[who] : who.phone, password: PASSWORD } });
  expect(r.status(), `login of ${JSON.stringify(who)}`).toBe(200);
  const page = await context.newPage();
  return { page, problems: watch(page) };
}

// An employee with these boxes, who has already chosen a password
export async function employee(w: World, name: string, boxes: Box[]) {
  const phone = uniquePhone();
  const r = (await w.as.owner.post('/api/v1/employees', { name, phone, boxes }).expect(201)).body;
  await firstLogin(API, w.loginCode, phone, r.temporaryPassword);
  return { phone, id: r.employee.id as string };
}

// The number of pixels the page is wider than the screen. 0 is right: a phone page must not move sideways.
export const tooWide = (page: Page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));

export const test = base.extend<object, { ownerDb: Db; world: World; busy: World }>({
  ownerDb: [
    async ({}, use) => {
      const db = createDb(process.env.MIGRATION_DATABASE_URL!);
      await use(db);
      await db.destroy();
    },
    { scope: 'worker' },
  ],
  // A wholesaler with a person for every job, and nothing else
  world: [async ({ ownerDb }, use) => use(await newWorld(ownerDb, API)), { scope: 'worker', timeout: 60_000 }],
  // A wholesaler with a document of every kind
  busy: [async ({ ownerDb }, use) => use(await busyWorld(ownerDb, API)), { scope: 'worker', timeout: 60_000 }],
});

let codes = 0;
export const uniqueCode = () => `e2e-${process.pid}-${Date.now() % 1_000_000}-${++codes}`;
