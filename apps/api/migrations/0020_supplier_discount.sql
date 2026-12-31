-- The public price and the supplier's discount on a line of a supplier invoice (C-120).
-- The cost price stays the value that everything else uses. Older lines have only the cost.
ALTER TABLE receipt_lines
  ADD COLUMN public_price numeric(12,2) CHECK (public_price >= 0),
  ADD COLUMN discount_percent numeric(5,2) CHECK (discount_percent >= 0 AND discount_percent < 100),
  ADD CHECK ((public_price IS NULL) = (discount_percent IS NULL));
