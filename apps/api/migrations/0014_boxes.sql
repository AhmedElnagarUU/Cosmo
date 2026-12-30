-- Boxes instead of job roles (C-22, C-31, C-64), and exactly one owner (C-108).
-- employee_roles stays as it was, unused, so this step can be undone.

CREATE TYPE employee_box AS ENUM (
  'selling', 'orders', 'preparation', 'delivery_planning', 'my_deliveries', 'stock', 'suppliers', 'returns', 'money', 'reports'
);

CREATE TABLE employee_boxes (
  employee_id uuid NOT NULL REFERENCES employees(id),
  box employee_box NOT NULL,
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  PRIMARY KEY (employee_id, box)
);

ALTER TABLE employees ADD COLUMN is_owner boolean NOT NULL DEFAULT false;

-- The copy below reads every wholesaler. The owner of the tables is under row level security too (FORCE),
-- so it is lifted for the owner only, inside this transaction, and put back at the end.
ALTER TABLE employees NO FORCE ROW LEVEL SECURITY;
ALTER TABLE employee_roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE users NO FORCE ROW LEVEL SECURITY;

-- One owner stays: the oldest active one
UPDATE employees SET is_owner = true
WHERE id IN (
  SELECT DISTINCT ON (e.wholesaler_id) e.id
  FROM employees e
  JOIN employee_roles r ON r.employee_id = e.id AND r.role = 'owner'
  JOIN users u ON u.id = e.user_id
  ORDER BY e.wholesaler_id, u.is_active DESC, e.created_at, e.id
);
CREATE UNIQUE INDEX one_owner_per_wholesaler ON employees (wholesaler_id) WHERE is_owner;

-- Every other person keeps what they can do today. Another owner gets every box.
INSERT INTO employee_boxes (employee_id, box, wholesaler_id)
SELECT DISTINCT r.employee_id, b.box, r.wholesaler_id
FROM employee_roles r
JOIN employees e ON e.id = r.employee_id AND NOT e.is_owner
CROSS JOIN LATERAL unnest(
  CASE r.role
    WHEN 'owner' THEN enum_range(NULL::employee_box)
    WHEN 'sales' THEN ARRAY['selling']::employee_box[]
    WHEN 'stock_manager' THEN ARRAY['orders', 'preparation', 'stock', 'suppliers', 'returns']::employee_box[]
    WHEN 'delivery_manager' THEN ARRAY['delivery_planning']::employee_box[]
    WHEN 'accountant' THEN ARRAY['money']::employee_box[]
    WHEN 'delivery' THEN ARRAY['my_deliveries']::employee_box[]
  END
) AS b(box);

ALTER TABLE employees FORCE ROW LEVEL SECURITY;
ALTER TABLE employee_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE employee_boxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_boxes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON employee_boxes
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);
GRANT SELECT, INSERT, DELETE ON employee_boxes TO cosmo_app;

-- The app may create the owner with a new wholesaler, but never move the ownership
REVOKE UPDATE ON employees FROM cosmo_app;
GRANT UPDATE (name) ON employees TO cosmo_app;
