import { can, type Access, type Action, type Box } from '@cosmo/shared';
import type { IconName } from '@/components/icon';

export type Group = '' | 'sell' | 'stock' | 'money' | 'manage';
export interface MenuItem {
  href: string;
  icon: IconName;
  group: Group;
  label: string; // a key of "nav" in the message files
}

// The menu of employees. The boxes decide what is shown (C-64), so the employee form can show
// what a person will see before it is saved. The backend checks every request again.
const STAFF: Array<MenuItem & { needs: Action | 'everyone' | 'owner' }> = [
  { href: '/app', icon: 'home', group: '', label: 'home', needs: 'everyone' },
  { href: '/app/cart', icon: 'bag', group: 'sell', label: 'cart', needs: 'orders.place' },
  { href: '/app/shortage-list', icon: 'paste', group: 'sell', label: 'shortageList', needs: 'orders.place' },
  { href: '/app/orders', icon: 'list', group: 'sell', label: 'orders', needs: 'orders.view' },
  { href: '/app/delivery', icon: 'truck', group: 'sell', label: 'delivery', needs: 'trips.list' },
  { href: '/app/my-trips', icon: 'truck', group: 'sell', label: 'myTrips', needs: 'trips.drive' },
  { href: '/app/returns', icon: 'undo', group: 'sell', label: 'returns', needs: 'returns.view' },
  { href: '/app/customers', icon: 'users', group: 'sell', label: 'customers', needs: 'customers.list' },
  { href: '/app/goods-back', icon: 'inbox', group: 'stock', label: 'goodsBack', needs: 'goodsBack.list' },
  { href: '/app/products', icon: 'box', group: 'stock', label: 'products', needs: 'products.view' },
  { href: '/app/stock', icon: 'clock', group: 'stock', label: 'stock', needs: 'expiry.view' },
  { href: '/app/lists', icon: 'tag', group: 'stock', label: 'lists', needs: 'products.manage' },
  { href: '/app/receipts', icon: 'inbox', group: 'stock', label: 'receipts', needs: 'suppliers.view' },
  { href: '/app/supplier-returns', icon: 'undo', group: 'stock', label: 'supplierReturns', needs: 'suppliers.view' },
  { href: '/app/suppliers', icon: 'shop', group: 'stock', label: 'suppliers', needs: 'suppliers.list' },
  { href: '/app/payments', icon: 'money', group: 'money', label: 'payments', needs: 'money.manage' },
  { href: '/app/invoices', icon: 'invoice', group: 'money', label: 'invoices', needs: 'invoices.view' },
  { href: '/app/balances', icon: 'scale', group: 'money', label: 'balances', needs: 'balances.view' },
  { href: '/app/reports', icon: 'chart', group: 'money', label: 'reports', needs: 'reports.sales' },
  { href: '/app/resets', icon: 'key', group: 'manage', label: 'resets', needs: 'customers.manage' },
  { href: '/app/activity', icon: 'pulse', group: 'manage', label: 'activity', needs: 'owner' },
  { href: '/app/employees', icon: 'user', group: 'manage', label: 'employees', needs: 'owner' },
  { href: '/app/settings', icon: 'gear', group: 'manage', label: 'settings', needs: 'owner' },
  { href: '/app/notifications', icon: 'bell', group: '', label: 'notifications', needs: 'everyone' },
];

export const staffMenu = (who: Access): MenuItem[] =>
  STAFF.filter(({ needs }) => (needs === 'everyone' ? true : needs === 'owner' ? who.isOwner : can(who, needs)));

export const CUSTOMER_MENU: MenuItem[] = [
  { href: '/app', icon: 'home', group: '', label: 'home' },
  { href: '/app/catalog', icon: 'grid', group: '', label: 'catalog' },
  { href: '/app/cart', icon: 'bag', group: 'sell', label: 'cart' },
  { href: '/app/shortage-list', icon: 'paste', group: 'sell', label: 'shortageList' },
  { href: '/app/orders', icon: 'list', group: 'sell', label: 'myOrders' },
  { href: '/app/returns', icon: 'undo', group: 'sell', label: 'returns' },
  { href: '/app/invoices', icon: 'invoice', group: 'money', label: 'invoices' },
  { href: '/app/statement', icon: 'scale', group: 'money', label: 'statement' },
  { href: '/app/profile', icon: 'user', group: '', label: 'profile' },
  { href: '/app/notifications', icon: 'bell', group: '', label: 'notifications' },
];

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
};
export const firstScreen = (who: Access) => (!who.isOwner && who.boxes.length === 1 ? MAIN_SCREEN[who.boxes[0]!] : '/app');

// These only tick boxes on the employee form. No job name is saved (C-31).
export const QUICK_STARTS: Array<[key: 'sales' | 'warehouse' | 'delivery' | 'accountant', boxes: Box[]]> = [
  ['sales', ['selling']],
  ['warehouse', ['orders', 'preparation', 'stock', 'suppliers', 'returns']],
  ['delivery', ['my_deliveries']],
  ['accountant', ['money']],
];
