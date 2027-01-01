-- After the OWASP review (docs/technical/05-owasp-review.md).

-- A temporary password ends (C-109). It is empty once the person chose their own.
ALTER TABLE users ADD COLUMN temporary_password_expires_at timestamptz;
-- FORCE hides every row from the owner of the tables too, so without this the update would change nothing
ALTER TABLE users NO FORCE ROW LEVEL SECURITY;
UPDATE users SET temporary_password_expires_at = now() + interval '7 days' WHERE must_change_password;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

-- Pressing a button twice never counts twice, also when the first answer was lost (docs/technical/02-api-design.md)
ALTER TABLE supplier_payments ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX supplier_payments_idempotency ON supplier_payments (wholesaler_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE refunds ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX refunds_idempotency ON refunds (wholesaler_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
