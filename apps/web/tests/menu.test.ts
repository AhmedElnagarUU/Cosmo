import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOXES } from '@cosmo/shared';
import { CUSTOMER_MENU, firstScreen, isInside, staffMenu } from '@/lib/menu';

const owner = { isOwner: true, boxes: [] };
const hrefs = (menu: ReturnType<typeof staffMenu>) => menu.flatMap((i) => i.tabs.map((t) => t.href));

describe('the menu of employees', () => {
  it('has eleven links for the owner', () => {
    expect(staffMenu(owner).map((i) => i.label)).toEqual(['home', 'newOrder', 'orders', 'delivery', 'returns', 'products', 'suppliers', 'customers', 'money', 'reports', 'myBusiness']);
  });

  it('forgets no screen: each one is a link or a tab', () => {
    const folder = join(__dirname, '../app/[locale]/app');
    const screens = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => `/app/${f.name}`);
    const inMenus = new Set([...hrefs(staffMenu(owner)), ...hrefs(CUSTOMER_MENU)]);
    // Trips open from a list, and notifications from the bell
    expect(screens.filter((s) => !inMenus.has(s))).toEqual(['/app/notifications', '/app/trips']);
  });

  it('shows the first screen of every box, inside exactly one link', () => {
    for (const box of BOXES) {
      const who = { isOwner: false, boxes: [box] };
      const menu = staffMenu(who);
      expect(hrefs(menu), box).toContain(firstScreen(who));
      expect(menu.filter((i) => isInside(i, firstScreen(who))), box).toHaveLength(1);
    }
  });

  it('names a link by what it opens when only a later tab is allowed', () => {
    const labels = (box: (typeof BOXES)[number]) => staffMenu({ isOwner: false, boxes: [box] }).map((i) => i.label);
    expect(labels('my_deliveries')).toEqual(['home', 'myTrips']);
    expect(labels('activity')).toEqual(['home', 'activity']);
    expect(labels('delivery_planning')).toContain('delivery');
  });

  it('knows which link a page inside belongs to', () => {
    const of = (path: string) => staffMenu(owner).find((i) => isInside(i, path))?.label;
    expect([of('/app'), of('/app/trips/1'), of('/app/receipts/1'), of('/app/stock')]).toEqual(['home', 'delivery', 'suppliers', 'products']);
  });
});
