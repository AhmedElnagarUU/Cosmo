import type { IconName } from '@/components/icon';

// The lines of "Do this now" (HOME-01). The server decides which ones wait and their order.
// Every line opens exactly its own list.
export const TODO = {
  orderProblems: { href: '/app/orders?tab=problem', icon: 'alert', problem: true },
  lateOrders: { href: '/app/orders?tab=late', icon: 'clock', problem: true },
  failedDeliveries: { href: '/app/goods-back', icon: 'alert', problem: true },
  expiredReturns: { href: '/app/returns?tab=collectSoon', icon: 'undo', problem: true },
  overdueInvoices: { href: '/app/invoices?tab=overdue', icon: 'alert', problem: true },
  lateSupplierInvoices: { href: '/app/receipts?pay=late', icon: 'alert', problem: true },
  acceptOrders: { href: '/app/orders?tab=placed', icon: 'list' },
  newPasswords: { href: '/app/resets', icon: 'key' },
  prepareOrders: { href: '/app/orders?tab=prepare', icon: 'box' },
  planOrders: { href: '/app/delivery?tab=ready', icon: 'truck' },
  driveTrips: { href: '/app/my-trips', icon: 'truck' },
  checkCash: { href: '/app/delivery?tab=finished', icon: 'money' },
  confirmPayments: { href: '/app/payments', icon: 'money' },
  checkReturns: { href: '/app/returns?tab=toCheck', icon: 'undo' },
  settleReturns: { href: '/app/returns?tab=toSettle', icon: 'undo' },
  expired: { href: '/app/stock?tab=expired', icon: 'clock' },
  nearExpiry: { href: '/app/stock?tab=near', icon: 'clock' },
  outOfStock: { href: '/app/products?stock=out', icon: 'box' },
} as const satisfies Record<string, { href: string; icon: IconName; problem?: true }>;
export type TodoKey = keyof typeof TODO;

// The first steps of a new owner (OWN-19)
export const START = {
  hours: { href: '/app/settings', icon: 'clock' },
  products: { href: '/app/products/import', icon: 'box' },
  customers: { href: '/app/customers/new', icon: 'shop' },
  employees: { href: '/app/employees/new', icon: 'users' },
} as const satisfies Record<string, { href: string; icon: IconName }>;
export type StartKey = keyof typeof START;

// More lines than this stay behind "Show all"
export const TODO_SHORT = 6;
