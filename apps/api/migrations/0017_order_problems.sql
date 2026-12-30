-- "There is a problem": the person who prepares an order tells the owner (C-111)
CREATE TABLE order_problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  order_id uuid NOT NULL REFERENCES orders(id),
  reason text NOT NULL,
  reported_by uuid NOT NULL REFERENCES users(id),
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  solved_by uuid REFERENCES users(id),
  solved_at timestamptz,
  CHECK ((solved_by IS NULL) = (solved_at IS NULL))
);
CREATE INDEX order_problems_order ON order_problems (order_id);
-- The same problem of one order is open only once, so a second tap changes nothing
CREATE UNIQUE INDEX order_problems_open ON order_problems (order_id, reason) WHERE solved_at IS NULL;

ALTER TABLE order_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_problems FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON order_problems
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON order_problems TO cosmo_app;
