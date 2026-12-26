-- Platform administration: our own admin panel, product suggestions, and images.
-- See docs/technical/01-database-design.md, area 10, and docs/technical/04-security.md.
--
-- The panel connects as cosmo_platform, a separate database user. Only that user can read
-- across wholesalers, and only the columns granted below: never cost prices or stock.
-- cosmo_app, which serves the wholesalers, keeps seeing one wholesaler at a time.

-- Images are never changed. A new picture is a new row, so a product keeps the picture it was given.
-- wholesaler_id is null for the pictures of the shared suggestions.
CREATE TABLE images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid REFERENCES wholesalers(id),
  large bytea NOT NULL,
  small bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Names and pictures the platform owner offers. A wholesaler starts a product from one and owns the copy.
CREATE TABLE product_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  image_id uuid REFERENCES images(id),
  is_active boolean NOT NULL DEFAULT true,
  -- Both names, normalized for search. The unique key refuses the same product twice.
  search_text text NOT NULL,
  name_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_suggestions_search ON product_suggestions USING gin (search_text gin_trgm_ops);

ALTER TABLE products ADD COLUMN image_id uuid REFERENCES images(id);
ALTER TABLE products ADD COLUMN suggestion_id uuid REFERENCES product_suggestions(id);
CREATE INDEX products_image ON products (image_id) WHERE image_id IS NOT NULL;
CREATE INDEX products_suggestion ON products (suggestion_id) WHERE suggestion_id IS NOT NULL;

CREATE TABLE platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL,
  password_hash text NOT NULL,
  totp_secret text NOT NULL,
  -- The last authenticator code used, so one code works only once
  last_totp_step bigint NOT NULL DEFAULT 0,
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform_backup_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES platform_admins(id),
  code_hash text NOT NULL,
  used_at timestamptz,
  UNIQUE (admin_id, code_hash)
);

CREATE TABLE platform_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES platform_admins(id),
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE platform_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES platform_admins(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_activity_list ON platform_activity (created_at DESC);

-- Images: a wholesaler works with its own and can read the shared ones
ALTER TABLE images ENABLE ROW LEVEL SECURITY;
ALTER TABLE images FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON images
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);
CREATE POLICY shared_read ON images FOR SELECT TO cosmo_app USING (wholesaler_id IS NULL);
CREATE POLICY platform_read ON images FOR SELECT TO cosmo_platform USING (true);
CREATE POLICY platform_add ON images FOR INSERT TO cosmo_platform WITH CHECK (wholesaler_id IS NULL);
CREATE POLICY platform_remove ON images FOR DELETE TO cosmo_platform USING (wholesaler_id IS NULL);
GRANT SELECT, INSERT, DELETE ON images TO cosmo_app, cosmo_platform;

GRANT SELECT ON product_suggestions TO cosmo_app;

-- What the panel may read across wholesalers
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'employees', 'employee_roles', 'customers', 'products'] LOOP
    EXECUTE format('CREATE POLICY platform_read ON %I FOR SELECT TO cosmo_platform USING (true)', t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO cosmo_platform;
GRANT SELECT, INSERT, UPDATE ON wholesalers TO cosmo_platform;
GRANT SELECT (id, wholesaler_id, phone, user_type, is_active, last_login_at) ON users TO cosmo_platform;
GRANT SELECT (id, wholesaler_id, user_id, name) ON employees TO cosmo_platform;
GRANT SELECT (employee_id, role, wholesaler_id) ON employee_roles TO cosmo_platform;
GRANT SELECT (id, wholesaler_id, business_name, contact_person, phone, address, area, is_active, created_at) ON customers TO cosmo_platform;
GRANT SELECT (id, wholesaler_id, product_type, name_ar, name_en, barcode, unit, pack_size, selling_price, image_id, suggestion_id, is_active, search_text, created_at) ON products TO cosmo_platform;
-- Creating a wholesaler and resetting an owner password. Row level security still applies to these writes.
GRANT INSERT ON settings, users, employees, employee_roles, activity_log TO cosmo_platform;
GRANT UPDATE (password_hash, must_change_password, failed_logins, locked_until, is_active) ON users TO cosmo_platform;
GRANT SELECT (id, user_id), DELETE ON sessions TO cosmo_platform;

GRANT SELECT, INSERT, UPDATE ON product_suggestions TO cosmo_platform;
GRANT SELECT, UPDATE ON platform_admins TO cosmo_platform;
GRANT SELECT, UPDATE ON platform_backup_codes TO cosmo_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_sessions TO cosmo_platform;
GRANT SELECT, INSERT ON platform_activity TO cosmo_platform;
