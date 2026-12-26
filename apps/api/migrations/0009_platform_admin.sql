-- Phase 13: the platform admin panel. See docs/sub-plans/13-platform-admin-panel.md (C-91, C-98, C-99).

-- The people who run the platform. They do not belong to any wholesaler.
CREATE TABLE platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  -- The authenticator secret, encrypted with PLATFORM_KEY
  totp_secret text NOT NULL,
  -- The 30-second step of the last accepted code. A code of this step or an older one is refused.
  totp_last_step int NOT NULL DEFAULT 0,
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES platform_admins(id),
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX platform_sessions_admin ON platform_sessions (admin_id);

-- What platform admins did. admin_id is empty when a command on the server did it.
CREATE TABLE platform_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES platform_admins(id),
  action text NOT NULL,
  wholesaler_id uuid REFERENCES wholesalers(id),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_activity_list ON platform_activity (at DESC);

-- Rows are visible only inside a transaction that sets app.platform (withPlatform in core/db.ts).
-- Tenant code never sets it, so a bug there cannot read or change these tables.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['platform_admins', 'platform_sessions', 'platform_activity'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY platform_only ON %I USING (current_setting(''app.platform'', true) = ''on'') WITH CHECK (current_setting(''app.platform'', true) = ''on'')',
      t);
  END LOOP;
END $$;

-- Everyone can still read wholesalers (needed to find one from its login link), but only platform code can write.
-- Not FORCE: the owner of the tables is used only for migrations and scripts. With FORCE, a later migration
-- that updates wholesalers would silently change nothing when that role is not a superuser.
ALTER TABLE wholesalers ENABLE ROW LEVEL SECURITY;
CREATE POLICY wholesalers_read ON wholesalers FOR SELECT USING (true);
CREATE POLICY wholesalers_platform_insert ON wholesalers FOR INSERT
  WITH CHECK (current_setting('app.platform', true) = 'on');
CREATE POLICY wholesalers_platform_update ON wholesalers FOR UPDATE
  USING (current_setting('app.platform', true) = 'on')
  WITH CHECK (current_setting('app.platform', true) = 'on');

GRANT INSERT (name, login_code), UPDATE (is_active) ON wholesalers TO cosmo_app;

-- Admins are made only by the scripts on the server, so the app cannot insert one,
-- replace an authenticator secret, or turn an admin back on.
GRANT SELECT, UPDATE (password_hash, must_change_password, totp_last_step, failed_logins, locked_until, last_login_at)
  ON platform_admins TO cosmo_app;
GRANT SELECT, INSERT, UPDATE (last_used_at, expires_at), DELETE ON platform_sessions TO cosmo_app;
-- Append-only, like activity_log (C-30)
GRANT SELECT, INSERT ON platform_activity TO cosmo_app;
