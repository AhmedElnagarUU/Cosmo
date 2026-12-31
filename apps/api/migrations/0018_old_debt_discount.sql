-- What a customer owed before Cosmo is an invoice without an order (C-112)
ALTER TABLE invoices ALTER COLUMN order_id DROP NOT NULL;
-- One old debt per customer, so a second tap changes nothing
CREATE UNIQUE INDEX invoices_one_old_debt ON invoices (customer_id) WHERE order_id IS NULL AND status <> 'cancelled';

-- The discount of the pharmacy from the public price. When it is set, the selling price is calculated from it (C-113)
ALTER TABLE medicine_details
  ADD COLUMN discount_percent numeric(5,2) CHECK (discount_percent > 0 AND discount_percent < 100),
  ADD CHECK (discount_percent IS NULL OR public_price IS NOT NULL);
