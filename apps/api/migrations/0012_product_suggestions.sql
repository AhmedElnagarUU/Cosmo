-- Product suggestions and the platform panel's lists (docs/sub-plans/15-product-suggestions.md, C-105 to C-107).

-- A name and a photo the platform offers. A wholesaler starts a product from one and owns the copy.
CREATE TABLE product_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  image_key text,
  is_active boolean NOT NULL DEFAULT true,
  -- Both names, normalized for search
  search_text text NOT NULL,
  -- The English name, normalized: the same product is not added twice
  name_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_suggestions_search ON product_suggestions USING gin (search_text gin_trgm_ops);

ALTER TABLE products ADD COLUMN suggestion_id uuid REFERENCES product_suggestions(id);
CREATE INDEX products_suggestion ON products (suggestion_id) WHERE suggestion_id IS NOT NULL;

-- Everyone reads suggestions, only platform code writes them
ALTER TABLE product_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY suggestions_read ON product_suggestions FOR SELECT USING (true);
CREATE POLICY suggestions_insert ON product_suggestions FOR INSERT WITH CHECK (current_setting('app.platform', true) = 'on');
CREATE POLICY suggestions_update ON product_suggestions FOR UPDATE
  USING (current_setting('app.platform', true) = 'on') WITH CHECK (current_setting('app.platform', true) = 'on');
GRANT SELECT, INSERT, UPDATE ON product_suggestions TO cosmo_app;

-- C-105: the panel may read customers and products of every wholesaler. Read only, and no other table.
CREATE POLICY platform_read ON customers FOR SELECT USING (current_setting('app.platform', true) = 'on');
CREATE POLICY platform_read ON products FOR SELECT USING (current_setting('app.platform', true) = 'on');

GRANT INSERT (phone, address), UPDATE (name, phone, address) ON wholesalers TO cosmo_app;
