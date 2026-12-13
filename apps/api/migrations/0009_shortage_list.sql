-- Phase 11, step 1: order from a shortage list, without the LLM.
-- See docs/sub-plans/11-order-from-shortage-list.md (C-93, C-96, C-97).
-- The sheet itself is never stored. Only the names a person confirmed are remembered.

CREATE TABLE product_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wholesaler_id uuid NOT NULL REFERENCES wholesalers(id),
  -- Step 1 remembers customers' names. Suppliers' names come with phase 12.
  owner_type text NOT NULL CHECK (owner_type IN ('customer', 'supplier')),
  owner_id uuid NOT NULL,
  -- The name as they write it, made comparable (Arabic spellings and marks made the same)
  alias_text text NOT NULL CHECK (alias_text <> '' AND length(alias_text) <= 200),
  product_id uuid NOT NULL REFERENCES products(id),
  confirmed_by uuid REFERENCES users(id),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wholesaler_id, owner_type, owner_id, alias_text)
);
CREATE INDEX product_aliases_product ON product_aliases (product_id);

ALTER TABLE product_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_aliases FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON product_aliases
  USING (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid)
  WITH CHECK (wholesaler_id = nullif(current_setting('app.wholesaler_id', true), '')::uuid);

-- A confirmed name can later point to another product, so UPDATE is allowed
GRANT SELECT, INSERT, UPDATE ON product_aliases TO cosmo_app;
