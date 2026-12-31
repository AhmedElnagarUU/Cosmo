-- Supplier invoices: what is paid and left on each one (C-117 to C-119).
-- Paid and left are calculated each time, so nothing here stores them.

-- Only an old debt is ever cancelled. The new value is not used in this file: PostgreSQL refuses that.
ALTER TYPE receipt_status ADD VALUE 'cancelled';

ALTER TABLE receipts
  ADD COLUMN due_date date,
  ADD COLUMN is_old_debt boolean NOT NULL DEFAULT false,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancelled_by uuid REFERENCES users(id),
  ADD COLUMN cancel_reason text,
  ADD CHECK ((cancelled_at IS NULL) = (cancel_reason IS NULL));
-- One old debt per supplier, so a second tap changes nothing (C-119)
CREATE UNIQUE INDEX receipts_one_old_debt ON receipts (supplier_id) WHERE is_old_debt AND cancelled_at IS NULL;

ALTER TABLE supplier_payments
  ADD COLUMN receipt_id uuid REFERENCES receipts(id),
  ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX supplier_payments_idempotency ON supplier_payments (wholesaler_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX supplier_payments_receipt ON supplier_payments (receipt_id) WHERE receipt_id IS NOT NULL;
