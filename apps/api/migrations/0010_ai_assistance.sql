-- Phases 11 and 12: AI assistance. See docs/workflows/11-ai-assistance.md (C-93 to C-97).

-- AI is off until the owner switches it on. The limit is what one month may cost (OWN-16).
ALTER TABLE settings
  ADD COLUMN ai_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN ai_monthly_limit_usd numeric(8,2) NOT NULL DEFAULT 5 CHECK (ai_monthly_limit_usd BETWEEN 1 AND 100);

CREATE TYPE alias_owner_type AS ENUM ('customer', 'supplier');
CREATE TYPE ai_feature AS ENUM ('shortage_list', 'supplier_invoice');
CREATE TYPE ai_result AS ENUM ('ok', 'failed', 'over_limit');

-- C-97: the name a customer or supplier uses for a product, once a person confirmed it
CREATE TABLE product_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  owner_type alias_owner_type NOT NULL,
  owner_id uuid NOT NULL,
  alias_text text NOT NULL CHECK (length(alias_text) BETWEEN 1 AND 300),
  product_id uuid NOT NULL REFERENCES products(id),
  confirmed_by uuid REFERENCES users(id),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wholesaler_id, owner_type, owner_id, alias_text)
);

-- One row for each LLM request. Never the file or the rows that were sent.
CREATE TABLE ai_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  feature ai_feature NOT NULL,
  model text NOT NULL,
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  result ai_result NOT NULL,
  requested_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_requests_month ON ai_requests (wholesaler_id, created_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['product_aliases', 'ai_requests'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (wholesaler_id = nullif(current_setting(''app.wholesaler_id'', true), '''')::uuid)
         WITH CHECK (wholesaler_id = nullif(current_setting(''app.wholesaler_id'', true), '''')::uuid)', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON product_aliases TO cosmo_app;
GRANT SELECT, INSERT ON ai_requests TO cosmo_app;
