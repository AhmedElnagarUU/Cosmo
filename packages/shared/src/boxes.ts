export type UserType = 'employee' | 'customer';

// A box is one part of the work. The owner gives boxes to employees (C-22, C-31).
export const BOXES = [
  'selling',
  'orders',
  'preparation',
  'delivery_planning',
  'my_deliveries',
  'stock',
  'suppliers',
  'returns',
  'money',
  'reports',
  'activity',
] as const;
export type Box = (typeof BOXES)[number];

// What each action needs: any one of these boxes (C-64). This is the only list.
// The backend checks, the menu, the home page, and the notifications all read it.
// The owner can do everything, so work that is only for the owner is not here.
export const ACTIONS = {
  'customers.list': ['selling', 'money', 'delivery_planning'], // name, address, and phone
  'customers.view': ['selling', 'money'], // everything about them, with their statement
  'customers.manage': ['selling'],
  'balances.view': ['selling', 'money', 'reports'],

  'orders.view': ['selling', 'orders', 'preparation', 'delivery_planning', 'returns', 'money'],
  'orders.place': ['selling'],
  'orders.follow': ['selling', 'orders'], // how many wait for an answer
  'orders.decide': ['orders'], // accept, reject, cancel
  'orders.prepare': ['preparation'],

  'trips.list': ['delivery_planning', 'money'],
  'trips.open': ['delivery_planning', 'money', 'my_deliveries'], // with only "My deliveries": own trips
  'trips.plan': ['delivery_planning'],
  'trips.drive': ['my_deliveries'],
  'goodsBack.list': ['returns', 'delivery_planning'],
  'goodsBack.confirm': ['returns'],

  'products.view': ['selling', 'stock', 'suppliers', 'money'],
  'products.quantity': ['selling', 'orders', 'stock', 'suppliers'],
  'products.cost': ['stock', 'suppliers', 'money'],
  'products.manage': ['stock'],
  'batches.view': ['stock', 'suppliers'],
  'stock.manage': ['stock'],
  'expiry.view': ['stock', 'reports'],

  'suppliers.list': ['suppliers', 'money', 'reports'], // name and what we owe
  'suppliers.view': ['suppliers', 'money'],
  'suppliers.manage': ['suppliers'],

  'invoices.view': ['selling', 'money'],
  'money.manage': ['money'],

  'returns.view': ['selling', 'returns', 'money'],
  'returns.start': ['selling', 'returns'],
  'returns.check': ['returns'],

  'reports.sales': ['reports'],
  'reports.stockValue': ['reports', 'stock'],

  'activity.view': ['activity'], // who did what, everywhere in the app

  'ai.use': ['selling', 'suppliers'],
} as const satisfies Record<string, readonly Box[]>;
export type Action = keyof typeof ACTIONS;

export interface Access {
  isOwner: boolean;
  boxes: readonly Box[];
}

export const can = (who: Access, action: Action) => who.isOwner || (ACTIONS[action] as readonly Box[]).some((b) => who.boxes.includes(b));

// Without repeats, always in the order of BOXES
export const sortBoxes = (boxes: readonly Box[]): Box[] => BOXES.filter((b) => boxes.includes(b));
