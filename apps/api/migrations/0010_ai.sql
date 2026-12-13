-- AI assistance: the owner's switch, the monthly limit, and the usage log (C-95, OWN-16).
-- Shared by every AI feature: the shortage list (sub-plan 11) and the supplier invoice (sub-plan 12).
-- See docs/workflows/11-ai-assistance.md.

-- One row per wholesaler, created the first time the owner saves it. No row means AI is off.
CREATE TABLE ai_settings (
  wholesaler_id uuid PRIMARY KEY REFERENCES wholesalers(id),
  enabled boolean NOT NULL DEFAULT false,
  -- In US dollars, because the LLM provider bills in dollars (O-11 sets the amount)
  monthly_limit_usd numeric(10,2) NOT NULL DEFAULT 10 CHECK (monthly_limit_usd >= 0),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per LLM request: who, which feature, size, cost, and result. Never file contents or row text.
CREATE TABLE ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  user_id uuid REFERENCES users(id),
  feature text NOT NULL CHECK (feature IN ('shortage_match', 'shortage_read', 'invoice_read')),
  model text NOT NULL,
  input_tokens int NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens int NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  outcome text NOT NULL CHECK (outcome IN ('ok', 'refused', 'invalid', 'failed')),
  -- Rows sent or read in this request
  items int NOT NULL DEFAULT 0 CHECK (items >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_month ON ai_usage (wholesaler_id, created_at);

ALTER TABLE ai_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_settings
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_usage
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE ON ai_settings TO cosmo_app;
-- The usage log is history: it is only added to and read
GRANT SELECT, INSERT ON ai_usage TO cosmo_app;
