-- Fewer required product fields (C-66), no extra fields (C-71), fewer settings (C-40),
-- and no tracking of the signed paper (C-44).

-- An empty value means "not known". It is never replaced by a guess.
ALTER TABLE products
  ALTER COLUMN brand_id DROP NOT NULL,
  ALTER COLUMN category_id DROP NOT NULL,
  ALTER COLUMN unit DROP NOT NULL,
  ALTER COLUMN pack_size DROP NOT NULL,
  ALTER COLUMN cost_price DROP NOT NULL;

ALTER TABLE medicine_details
  ALTER COLUMN active_ingredient DROP NOT NULL,
  ALTER COLUMN strength DROP NOT NULL,
  ALTER COLUMN dosage_form_id DROP NOT NULL,
  ALTER COLUMN storage DROP DEFAULT,
  ALTER COLUMN storage DROP NOT NULL;

DROP TABLE extra_field_values;
DROP TABLE extra_fields;
DROP TYPE extra_field_type;

-- The checks below look at every wholesaler. The owner of the tables is under row level security too (FORCE),
-- so it is lifted for the owner only, inside this transaction, and put back at the end.
ALTER TABLE supplier_returns NO FORCE ROW LEVEL SECURITY;
ALTER TABLE trips NO FORCE ROW LEVEL SECURITY;
ALTER TABLE trip_stops NO FORCE ROW LEVEL SECURITY;
ALTER TABLE payments NO FORCE ROW LEVEL SECURITY;

-- Nobody could approve or reject these after this change, and their stock would stay held forever
DO $$
DECLARE waiting int;
BEGIN
  SELECT count(*) INTO waiting FROM supplier_returns WHERE status = 'waiting_for_owner';
  IF waiting > 0 THEN
    RAISE EXCEPTION '% supplier return(s) still wait for the owner. Approve or reject them in the app first, then run this again.', waiting;
  END IF;
END $$;

-- Trips that waited only for a signed paper are closed now
UPDATE trips t SET status = 'closed', closed_at = now()
WHERE t.status = 'finished'
  AND t.cash_received IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM payments p JOIN trip_stops s ON s.id = p.trip_stop_id
    WHERE s.trip_id = t.id AND p.status = 'waiting'
  );

ALTER TABLE supplier_returns FORCE ROW LEVEL SECURITY;
ALTER TABLE trips FORCE ROW LEVEL SECURITY;
ALTER TABLE trip_stops FORCE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

ALTER TABLE trip_stops
  DROP COLUMN signed_paper_received,
  DROP COLUMN paper_received_by,
  DROP COLUMN paper_received_at;

ALTER TABLE settings
  DROP COLUMN default_credit_days,
  DROP COLUMN invoice_timing,
  DROP COLUMN near_expiry_months,
  DROP COLUMN supplier_return_approval,
  DROP COLUMN max_extra_fields,
  DROP COLUMN ai_enabled,
  DROP COLUMN ai_monthly_limit_usd;
DROP TYPE invoice_timing;
