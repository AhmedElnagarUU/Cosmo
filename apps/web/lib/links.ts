import type { Me } from '@/lib/api';
import { may } from '@/lib/me-context';

// The screen of the thing that a notification or a line of the activity log is about.
// null when this person may not open it, so a tap never leads to a refused page.
export function linkTo(me: Me, type: string | null, id: string | null): string | null {
  const customer = me.userType === 'customer';
  switch (type) {
    case 'order':
      return id && (customer || may(me, 'orders.view')) ? `/app/orders/${id}` : null;
    case 'trip':
      return id && may(me, 'trips.open') ? `/app/trips/${id}` : null;
    case 'product':
      return id && may(me, 'products.view') ? `/app/products/${id}` : null;
    case 'invoice':
      return id && (customer || may(me, 'invoices.view')) ? `/app/invoices/${id}` : null;
    case 'payment':
      return may(me, 'money.manage') ? '/app/payments' : null;
    case 'customer':
      return id && may(me, 'customers.view') ? `/app/customers/${id}` : null;
    case 'customer_return':
      return id && (customer || may(me, 'returns.view')) ? `/app/returns/${id}` : null;
    case 'supplier':
      return id && may(me, 'suppliers.view') ? `/app/suppliers/${id}` : null;
    case 'receipt':
      return id && may(me, 'suppliers.view') ? `/app/receipts/${id}` : null;
    case 'supplier_return':
      return id && may(me, 'suppliers.view') ? `/app/supplier-returns/${id}` : null;
    case 'password_reset_request':
      return may(me, 'customers.manage') ? '/app/resets' : null;
    case 'employee':
      return id && me.isOwner ? `/app/employees/${id}` : null;
    case 'settings':
      return me.isOwner ? '/app/settings' : null;
    default:
      return null;
  }
}
