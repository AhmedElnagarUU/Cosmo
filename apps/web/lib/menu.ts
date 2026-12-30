import { can, type Access, type Action, type Box } from '@cosmo/shared';
import type { IconName } from '@/components/icon';

export interface Tab {
  href: string;
  label: string; // a key of "nav" in the message files
}
export interface MenuItem extends Tab {
  icon: IconName;
  // The screens of this link. More than one: they are shown as tabs at the top.
  tabs: Tab[];
  // Other addresses that belong to this link, for example one trip
  also?: string[];
}
type Screen = Tab & { needs: Action | 'everyone' | 'owner' };

// The menu of employees: at most eleven links, in the order of the work. Notifications are the bell.
// The boxes decide what is shown (C-64), so the employee form can show what a person will see
// before it is saved. The backend checks every request again.
const STAFF: Array<{ label: string; icon: IconName; screens: Screen[]; also?: string[] }> = [
  { label: 'home', icon: 'home', screens: [{ href: '/app', label: 'home', needs: 'everyone' }] },
  {
    label: 'newOrder',
    icon: 'bag',
    screens: [
      { href: '/app/cart', label: 'cart', needs: 'orders.place' },
      { href: '/app/shortage-list', label: 'shortageList', needs: 'orders.place' },
    ],
  },
  { label: 'orders', icon: 'list', screens: [{ href: '/app/orders', label: 'orders', needs: 'orders.view' }] },
  {
    label: 'delivery',
    icon: 'truck',
    also: ['/app/trips'],
    screens: [
      { href: '/app/delivery', label: 'allTrips', needs: 'trips.list' },
      { href: '/app/my-trips', label: 'myTrips', needs: 'trips.drive' },
    ],
  },
  {
    label: 'returns',
    icon: 'undo',
    screens: [
      { href: '/app/returns', label: 'returns', needs: 'returns.view' },
      { href: '/app/goods-back', label: 'goodsBack', needs: 'goodsBack.list' },
    ],
  },
  {
    label: 'products',
    icon: 'box',
    screens: [
      { href: '/app/products', label: 'products', needs: 'products.view' },
      { href: '/app/stock', label: 'stock', needs: 'expiry.view' },
      { href: '/app/lists', label: 'lists', needs: 'products.manage' },
    ],
  },
  {
    label: 'suppliers',
    icon: 'shop',
    screens: [
      { href: '/app/suppliers', label: 'suppliers', needs: 'suppliers.list' },
      { href: '/app/receipts', label: 'receipts', needs: 'suppliers.view' },
      { href: '/app/supplier-returns', label: 'supplierReturns', needs: 'suppliers.view' },
    ],
  },
  {
    label: 'customers',
    icon: 'users',
    screens: [
      { href: '/app/customers', label: 'customers', needs: 'customers.list' },
      { href: '/app/resets', label: 'resets', needs: 'customers.manage' },
    ],
  },
  {
    label: 'money',
    icon: 'money',
    also: ['/app/statement'],
    screens: [
      { href: '/app/payments', label: 'payments', needs: 'money.manage' },
      { href: '/app/invoices', label: 'invoices', needs: 'invoices.view' },
      { href: '/app/balances', label: 'balances', needs: 'balances.view' },
    ],
  },
  {
    label: 'reports',
    icon: 'chart',
    screens: [
      { href: '/app/reports', label: 'reports', needs: 'reports.sales' },
      { href: '/app/activity', label: 'activity', needs: 'activity.view' },
    ],
  },
  {
    label: 'myBusiness',
    icon: 'gear',
    screens: [
      { href: '/app/employees', label: 'employees', needs: 'owner' },
      { href: '/app/settings', label: 'settings', needs: 'owner' },
    ],
  },
];

export const staffMenu = (who: Access): MenuItem[] =>
  STAFF.flatMap(({ label, icon, screens, also }) => {
    const tabs = screens.filter(({ needs }) => (needs === 'everyone' ? true : needs === 'owner' ? who.isOwner : can(who, needs)));
    const first = tabs[0];
    if (!first) return [];
    // With only one of the later screens, the link says exactly what it opens, for example "My trips"
    return [{ href: first.href, label: tabs.length > 1 || first === screens[0] ? label : first.label, icon, also, tabs }];
  });

const single = (href: string, icon: IconName, label: string): MenuItem => ({ href, icon, label, tabs: [{ href, label }] });
export const CUSTOMER_MENU: MenuItem[] = [
  single('/app', 'home', 'home'),
  single('/app/catalog', 'grid', 'catalog'),
  single('/app/cart', 'bag', 'cart'),
  single('/app/shortage-list', 'paste', 'shortageList'),
  single('/app/orders', 'list', 'myOrders'),
  single('/app/returns', 'undo', 'returns'),
  single('/app/invoices', 'invoice', 'invoices'),
  single('/app/statement', 'scale', 'statement'),
  single('/app/profile', 'user', 'profile'),
];

// Is this address inside this link of the menu?
export const isInside = (item: { tabs: Array<{ href: string }>; also?: string[] }, pathname: string) =>
  [...item.tabs.map((t) => t.href), ...(item.also ?? [])].some((href) => pathname === href || (href !== '/app' && pathname.startsWith(href + '/')));

export const BOX_ICONS: Record<Box, IconName> = {
  selling: 'bag',
  orders: 'list',
  preparation: 'check',
  delivery_planning: 'users',
  my_deliveries: 'truck',
  stock: 'box',
  suppliers: 'shop',
  returns: 'undo',
  money: 'money',
  reports: 'chart',
  activity: 'pulse',
};

// The main screen of each box. Someone with one box starts there, not on the home page (BOX-02).
const MAIN_SCREEN: Record<Box, string> = {
  selling: '/app/cart',
  orders: '/app/orders',
  preparation: '/app/orders',
  delivery_planning: '/app/delivery',
  my_deliveries: '/app/my-trips',
  stock: '/app/products',
  suppliers: '/app/receipts',
  returns: '/app/returns',
  money: '/app/payments',
  reports: '/app/reports',
  activity: '/app/activity',
};
export const firstScreen = (who: Access) => (!who.isOwner && who.boxes.length === 1 ? MAIN_SCREEN[who.boxes[0]!] : '/app');

// These only tick boxes on the employee form. No job name is saved (C-31).
export const QUICK_STARTS: Array<[key: 'sales' | 'warehouse' | 'delivery' | 'accountant', boxes: Box[]]> = [
  ['sales', ['selling']],
  ['warehouse', ['orders', 'preparation', 'stock', 'suppliers', 'returns']],
  ['delivery', ['my_deliveries']],
  ['accountant', ['money']],
];
