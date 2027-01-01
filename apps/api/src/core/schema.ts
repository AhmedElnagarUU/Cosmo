import type { ColumnType, Generated } from 'kysely';

// Table types for Kysely. They match the SQL files in apps/api/migrations.
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type Uuid = Generated<string>;

export interface WholesalersTable {
  id: Uuid;
  name: string;
  login_code: string;
  phone: string | null;
  address: string | null;
  time_zone: Generated<string>;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface PlatformAdminsTable {
  id: Uuid;
  email: string;
  name: string;
  password_hash: string;
  must_change_password: Generated<boolean>;
  totp_secret: string;
  totp_last_step: Generated<number>;
  failed_logins: Generated<number>;
  locked_until: Timestamp | null;
  is_active: Generated<boolean>;
  last_login_at: Timestamp | null;
  created_at: Generated<Date>;
}

export interface PlatformSessionsTable {
  id: Uuid;
  admin_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  last_used_at: Timestamp;
  expires_at: Timestamp;
}

export interface PlatformActivityTable {
  id: Uuid;
  admin_id: string | null;
  action: string;
  wholesaler_id: string | null;
  details: ColumnType<Record<string, string>, string | undefined, never>;
  at: Generated<Date>;
}

export interface SettingsTable {
  wholesaler_id: string;
  default_credit_days: Generated<number>;
  invoice_timing: Generated<'on_accepted' | 'on_prepared' | 'on_delivered'>;
  near_expiry_months: Generated<number>;
  supplier_return_approval: Generated<boolean>;
  minimum_order_value: string | null;
  max_extra_fields: Generated<number>;
  ai_enabled: Generated<boolean>;
  ai_monthly_limit_usd: Generated<string>;
  updated_at: Generated<Date>;
}

export interface WorkingHoursTable {
  id: Uuid;
  wholesaler_id: string;
  day_of_week: number;
  opens_at: string;
  closes_at: string;
}

export interface ClosedDaysTable {
  id: Uuid;
  wholesaler_id: string;
  closed_on: ColumnType<string, string, string>;
  note: string | null;
}

export interface UsersTable {
  id: Uuid;
  wholesaler_id: string;
  phone: string;
  password_hash: string;
  user_type: 'employee' | 'customer';
  must_change_password: Generated<boolean>;
  temporary_password_expires_at: Timestamp | null;
  is_active: Generated<boolean>;
  failed_logins: Generated<number>;
  locked_until: Timestamp | null;
  last_login_at: Timestamp | null;
  created_at: Generated<Date>;
}

export interface EmployeesTable {
  id: Uuid;
  wholesaler_id: string;
  user_id: string;
  name: string;
  created_at: Generated<Date>;
}

export interface EmployeeRolesTable {
  employee_id: string;
  role: 'owner' | 'sales' | 'stock_manager' | 'delivery_manager' | 'accountant' | 'delivery';
  wholesaler_id: string;
}

export interface CustomersTable {
  id: Uuid;
  wholesaler_id: string;
  user_id: string;
  business_name: string;
  contact_person: string;
  phone: string;
  address: string;
  area: string | null;
  credit_allowed: Generated<boolean>;
  credit_days: number;
  is_active: Generated<boolean>;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface PasswordResetRequestsTable {
  id: Uuid;
  wholesaler_id: string;
  user_id: string;
  status: Generated<'waiting' | 'done'>;
  handled_by: string | null;
  requested_at: Generated<Date>;
  handled_at: Timestamp | null;
}

export interface SessionsTable {
  id: Uuid;
  user_id: string;
  wholesaler_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  last_used_at: Timestamp;
  expires_at: Timestamp;
}

export interface ActivityLogTable {
  id: Uuid;
  wholesaler_id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  reason: string | null;
  details: ColumnType<unknown, string | undefined, never>;
  is_important: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface NotificationsTable {
  id: Uuid;
  wholesaler_id: string;
  recipient_user_id: string;
  type: string;
  title_ar: string;
  title_en: string;
  body_ar: Generated<string>;
  body_en: Generated<string>;
  entity_type: string | null;
  entity_id: string | null;
  read_at: Timestamp | null;
  created_at: Generated<Date>;
}

export interface NotificationDeliveriesTable {
  id: Uuid;
  wholesaler_id: string;
  notification_id: string;
  channel: Generated<'in_app'>;
  status: Generated<'pending' | 'sent' | 'failed'>;
  sent_at: Timestamp | null;
}

type ListRow = { id: Uuid; wholesaler_id: string; name_ar: string; name_en: string; is_active: Generated<boolean> };
export interface CategoriesTable extends ListRow {
  applies_to: Generated<'medicine' | 'cosmetic' | 'both'>;
}
export type BrandsTable = ListRow;
export type DosageFormsTable = ListRow;

export interface ProductsTable {
  id: Uuid;
  wholesaler_id: string;
  product_type: 'medicine' | 'cosmetic';
  name_ar: string;
  name_en: string;
  barcode: string | null;
  brand_id: string;
  category_id: string;
  unit: string;
  pack_size: string;
  cost_price: string;
  selling_price: string;
  image_key: string | null;
  suggestion_id: string | null;
  description: string | null;
  track_batches: Generated<boolean>;
  is_active: Generated<boolean>;
  search_text: Generated<string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProductSuggestionsTable {
  id: Uuid;
  name_ar: string;
  name_en: string;
  image_key: string | null;
  is_active: Generated<boolean>;
  search_text: string;
  name_key: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface MedicineDetailsTable {
  product_id: string;
  wholesaler_id: string;
  active_ingredient: string;
  strength: string;
  dosage_form_id: string;
  storage: 'room' | 'fridge';
  public_price: string | null;
  registration_number: string | null;
  needs_prescription: boolean | null;
}

export interface CosmeticDetailsTable {
  product_id: string;
  wholesaler_id: string;
  shade_name: string | null;
  shade_number: string | null;
  suitable_for: string | null;
  period_after_opening_months: number | null;
}

export interface ExtraFieldsTable {
  id: Uuid;
  wholesaler_id: string;
  name_ar: string;
  name_en: string;
  field_type: 'text' | 'number' | 'yes_no' | 'date' | 'choice';
  choices: ColumnType<string[], string | undefined, string>;
  applies_to: 'medicine' | 'cosmetic' | 'both';
  is_required: boolean;
  shown_to_customers: boolean;
  is_active: Generated<boolean>;
  sort_order: Generated<number>;
  created_at: Generated<Date>;
}

export interface ExtraFieldValuesTable {
  product_id: string;
  extra_field_id: string;
  wholesaler_id: string;
  value: string;
}

export interface PriceHistoryTable {
  id: Uuid;
  wholesaler_id: string;
  product_id: string;
  price_type: 'selling' | 'cost';
  old_price: string | null;
  new_price: string;
  changed_by: string | null;
  changed_at: Generated<Date>;
}

export interface OffersTable {
  id: Uuid;
  wholesaler_id: string;
  product_id: string;
  offer_type: 'discount' | 'bonus';
  discount_percent: string | null;
  buy_quantity: number | null;
  free_quantity: number | null;
  starts_on: string | null;
  ends_on: string | null;
  is_active: Generated<boolean>;
  created_by: string | null;
  created_at: Generated<Date>;
  stopped_at: Timestamp | null;
}

export interface BatchesTable {
  id: Uuid;
  wholesaler_id: string;
  product_id: string;
  batch_number: string | null;
  expiry_date: string | null;
  qty_sellable: Generated<number>;
  qty_damaged: Generated<number>;
  qty_expired: Generated<number>;
  qty_held: Generated<number>;
  created_at: Generated<Date>;
}

export interface ProductStockTable {
  product_id: string;
  wholesaler_id: string;
  on_hand_sellable: Generated<number>;
  reserved: Generated<number>;
  held: Generated<number>;
}

export type MovementType =
  | 'opening' | 'adjustment' | 'damaged' | 'lost' | 'expired'
  | 'receipt' | 'order_reserved' | 'order_released' | 'trip_started' | 'delivery_failed_back'
  | 'customer_return' | 'supplier_return' | 'held' | 'unheld';

export interface StockMovementsTable {
  id: Uuid;
  wholesaler_id: string;
  product_id: string;
  batch_id: string | null;
  movement_type: MovementType;
  stock_state: 'sellable' | 'damaged' | 'expired' | 'held' | null;
  quantity_change: Generated<number>;
  reserved_change: Generated<number>;
  document_type: string | null;
  document_id: string | null;
  reason: string | null;
  note: string | null;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface DocumentCountersTable {
  wholesaler_id: string;
  doc_type: string;
  year: number;
  last_number: Generated<number>;
}
export interface SuppliersTable {
  id: Uuid;
  wholesaler_id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  address: string | null;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
}
export interface ReceiptsTable {
  id: Uuid;
  wholesaler_id: string;
  receipt_number: string | null;
  supplier_id: string;
  supplier_invoice_number: string | null;
  supplier_invoice_date: string | null;
  total_amount: Generated<string>;
  status: Generated<'draft' | 'confirmed'>;
  created_by: string | null;
  created_at: Generated<Date>;
  confirmed_by: string | null;
  confirmed_at: Timestamp | null;
}
export interface ReceiptLinesTable {
  id: Uuid;
  wholesaler_id: string;
  receipt_id: string;
  product_id: string;
  batch_number: string | null;
  expiry_date: string | null;
  batch_id: string | null;
  quantity: number;
  cost_price: string;
  line_order: Generated<number>;
}
export type SupplierReturnReason = 'expired' | 'near_expiry' | 'damaged' | 'wrong_product' | 'other';
export interface SupplierReturnsTable {
  id: Uuid;
  wholesaler_id: string;
  return_number: string;
  supplier_id: string;
  status: 'waiting_for_owner' | 'confirmed' | 'rejected';
  reason: SupplierReturnReason;
  note: string | null;
  total_value: Generated<string>;
  created_by: string | null;
  created_at: Generated<Date>;
  decided_by: string | null;
  decided_at: Timestamp | null;
  rejection_reason: string | null;
  confirmed_at: Timestamp | null;
}
export interface SupplierReturnLinesTable {
  id: Uuid;
  wholesaler_id: string;
  supplier_return_id: string;
  product_id: string;
  batch_id: string;
  stock_state: 'sellable' | 'damaged' | 'expired';
  quantity: number;
  cost_price: string;
}
export type PaymentMethod = 'cash' | 'bank_transfer' | 'instapay' | 'vodafone_cash' | 'other';
export interface SupplierPaymentsTable {
  id: Uuid;
  wholesaler_id: string;
  supplier_id: string;
  amount: string;
  method: PaymentMethod;
  paid_on: string;
  reference: string | null;
  recorded_by: string | null;
  created_at: Generated<Date>;
  cancelled_at: Timestamp | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  idempotency_key: string | null;
}

export type OrderStatusDb =
  | 'placed' | 'waiting_for_customer' | 'accepted' | 'rejected' | 'preparing' | 'ready'
  | 'out_for_delivery' | 'delivered' | 'delivery_failed' | 'cancelled';
export interface OrdersTable {
  id: Uuid;
  wholesaler_id: string;
  order_number: string;
  customer_id: string;
  placed_by: string;
  status: Generated<OrderStatusDb>;
  resume_status: OrderStatusDb | null;
  payment_choice: 'on_arrival' | 'credit';
  subtotal: string;
  discount_total: Generated<string>;
  total: string;
  placed_while_closed: Generated<boolean>;
  waiting_since: Timestamp | null;
  reported_to_owner: Generated<boolean>;
  preparing_by: string | null;
  idempotency_key: string | null;
  placed_at: Generated<Date>;
  updated_at: Generated<Date>;
}
export interface OrderLinesTable {
  id: Uuid;
  wholesaler_id: string;
  order_id: string;
  product_id: string;
  is_must_have: Generated<boolean>;
  ordered_qty: number;
  current_qty: number;
  bonus_qty: Generated<number>;
  unit_price: string;
  discount_percent: string | null;
  offer_id: string | null;
  offer_buy: number | null;
  offer_free: number | null;
  line_total: string;
  line_order: Generated<number>;
}
export interface OrderLineChangesTable {
  id: Uuid;
  wholesaler_id: string;
  order_line_id: string;
  stage: 'acceptance' | 'preparation';
  old_qty: number;
  new_qty: number;
  reason: 'not_found' | 'damaged' | 'expired' | 'other';
  note: string | null;
  changed_by: string | null;
  changed_at: Generated<Date>;
}
export interface OrderStatusHistoryTable {
  id: Uuid;
  wholesaler_id: string;
  order_id: string;
  from_status: OrderStatusDb | null;
  to_status: OrderStatusDb;
  changed_by: string | null;
  reason: string | null;
  changed_at: Generated<Date>;
}

export interface PicksTable {
  id: Uuid;
  wholesaler_id: string;
  order_line_id: string;
  batch_id: string;
  quantity: number;
  recommended_batch_id: string | null;
  picked_by: string | null;
  picked_at: Generated<Date>;
}
export interface TripsTable {
  id: Uuid;
  wholesaler_id: string;
  trip_number: string;
  delivery_person_id: string;
  status: Generated<'planned' | 'in_progress' | 'finished' | 'closed'>;
  created_by: string | null;
  created_at: Generated<Date>;
  started_at: Timestamp | null;
  finished_at: Timestamp | null;
  cash_expected: string | null;
  cash_received: string | null;
  cash_difference_note: string | null;
  closed_at: Timestamp | null;
}
export interface TripStopsTable {
  id: Uuid;
  wholesaler_id: string;
  trip_id: string;
  order_id: string;
  stop_position: number;
  trip_active: Generated<boolean>;
  result: Generated<'waiting' | 'delivered' | 'failed'>;
  failure_reason: 'not_available' | 'address_problem' | 'refused' | 'other' | null;
  failure_note: string | null;
  result_at: Timestamp | null;
  goods_back_confirmed: Generated<boolean>;
  goods_back_by: string | null;
  signed_paper_received: Generated<boolean>;
  paper_received_by: string | null;
  paper_received_at: Timestamp | null;
}
export type CustomerPaymentMethod = 'cash' | 'instapay' | 'vodafone_cash' | 'bank_transfer' | 'other';
export interface PaymentsTable {
  id: Uuid;
  wholesaler_id: string;
  order_id: string | null;
  invoice_id: string | null;
  customer_id: string;
  amount: string;
  method: CustomerPaymentMethod;
  reference: string | null;
  paid_on: string;
  status: 'waiting' | 'confirmed' | 'rejected' | 'cancelled';
  recorded_by: string | null;
  trip_stop_id: string | null;
  decided_by: string | null;
  decided_at: Timestamp | null;
  rejection_reason: string | null;
  cancel_reason: string | null;
  idempotency_key: string | null;
  created_at: Generated<Date>;
}
export interface CustomerReturnsTable {
  id: Uuid;
  wholesaler_id: string;
  return_number: string;
  order_id: string;
  invoice_id: string | null;
  customer_id: string;
  source: 'normal' | 'at_the_door';
  trip_stop_id: string | null;
  status: Generated<'requested' | 'received' | 'completed' | 'cancelled'>;
  reason: string;
  note: string | null;
  credit_amount: Generated<string>;
  applied_to_invoice: Generated<string>;
  left_over: Generated<string>;
  left_over_choice: string | null;
  created_by: string | null;
  created_at: Generated<Date>;
  checked_by: string | null;
  completed_at: Timestamp | null;
}
export interface CustomerReturnLinesTable {
  id: Uuid;
  wholesaler_id: string;
  customer_return_id: string;
  order_line_id: string;
  product_id: string;
  batch_id: string;
  quantity: number;
  condition: 'sellable' | 'damaged' | null;
  unit_credit: Generated<string>;
  line_credit: Generated<string>;
}
export interface InvoicesTable {
  id: Uuid;
  wholesaler_id: string;
  invoice_number: string;
  order_id: string;
  customer_id: string;
  invoice_date: string;
  due_date: string;
  payment_choice: 'on_arrival' | 'credit';
  subtotal: string;
  discount_total: Generated<string>;
  total: string;
  confirmed_paid: Generated<string>;
  return_credit: Generated<string>;
  status: Generated<'unpaid' | 'partially_paid' | 'paid' | 'cancelled'>;
  created_at: Generated<Date>;
  cancelled_at: Timestamp | null;
}
export interface InvoiceLinesTable {
  id: Uuid;
  wholesaler_id: string;
  invoice_id: string;
  order_line_id: string | null;
  product_id: string;
  product_name_ar: string;
  product_name_en: string;
  quantity: number;
  is_bonus: Generated<boolean>;
  unit_price: string;
  discount_percent: string | null;
  line_total: string;
  line_order: Generated<number>;
}
export interface RefundsTable {
  id: Uuid;
  wholesaler_id: string;
  customer_return_id: string;
  customer_id: string;
  amount: string;
  method: 'cash' | 'instapay' | 'vodafone_cash';
  reference: string | null;
  refunded_on: string;
  recorded_by: string | null;
  idempotency_key: string | null;
  created_at: Generated<Date>;
}
export interface ProductAliasesTable {
  id: Uuid;
  wholesaler_id: string;
  owner_type: 'customer' | 'supplier';
  owner_id: string;
  alias_text: string;
  product_id: string;
  confirmed_by: string | null;
  confirmed_at: Generated<Date>;
}

export interface AiRequestsTable {
  id: Uuid;
  wholesaler_id: string;
  feature: 'shortage_list' | 'supplier_invoice';
  model: string;
  input_tokens: Generated<number>;
  output_tokens: Generated<number>;
  cost_usd: Generated<string>;
  result: 'ok' | 'failed' | 'over_limit';
  requested_by: string | null;
  created_at: Generated<Date>;
}

export interface Database {
  product_aliases: ProductAliasesTable;
  ai_requests: AiRequestsTable;
  wholesalers: WholesalersTable;
  platform_admins: PlatformAdminsTable;
  platform_sessions: PlatformSessionsTable;
  platform_activity: PlatformActivityTable;
  settings: SettingsTable;
  working_hours: WorkingHoursTable;
  closed_days: ClosedDaysTable;
  users: UsersTable;
  employees: EmployeesTable;
  employee_roles: EmployeeRolesTable;
  customers: CustomersTable;
  password_reset_requests: PasswordResetRequestsTable;
  sessions: SessionsTable;
  activity_log: ActivityLogTable;
  notifications: NotificationsTable;
  notification_deliveries: NotificationDeliveriesTable;
  categories: CategoriesTable;
  brands: BrandsTable;
  dosage_forms: DosageFormsTable;
  products: ProductsTable;
  product_suggestions: ProductSuggestionsTable;
  medicine_details: MedicineDetailsTable;
  cosmetic_details: CosmeticDetailsTable;
  extra_fields: ExtraFieldsTable;
  extra_field_values: ExtraFieldValuesTable;
  price_history: PriceHistoryTable;
  offers: OffersTable;
  batches: BatchesTable;
  product_stock: ProductStockTable;
  stock_movements: StockMovementsTable;
  document_counters: DocumentCountersTable;
  suppliers: SuppliersTable;
  receipts: ReceiptsTable;
  receipt_lines: ReceiptLinesTable;
  supplier_returns: SupplierReturnsTable;
  supplier_return_lines: SupplierReturnLinesTable;
  supplier_payments: SupplierPaymentsTable;
  orders: OrdersTable;
  order_lines: OrderLinesTable;
  order_line_changes: OrderLineChangesTable;
  order_status_history: OrderStatusHistoryTable;
  picks: PicksTable;
  trips: TripsTable;
  trip_stops: TripStopsTable;
  payments: PaymentsTable;
  customer_returns: CustomerReturnsTable;
  customer_return_lines: CustomerReturnLinesTable;
  invoices: InvoicesTable;
  invoice_lines: InvoiceLinesTable;
  refunds: RefundsTable;
}
