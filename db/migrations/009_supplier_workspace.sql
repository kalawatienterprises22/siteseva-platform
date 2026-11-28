-- Supplier workspace foundation. Additive and data-preserving.
INSERT INTO app_roles(role_key,label)
VALUES ('SUPPLIER','Supplier')
ON CONFLICT (role_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS supplier_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES app_organizations(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  product_name text NOT NULL CHECK (length(trim(product_name)) BETWEEN 2 AND 160),
  category text NOT NULL CHECK (length(trim(category)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT 'unit',
  unit_price numeric(14,2) CHECK (unit_price IS NULL OR unit_price >= 0),
  availability text NOT NULL DEFAULT 'AVAILABLE' CHECK (availability IN ('AVAILABLE','LIMITED','OUT_OF_STOCK')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','PAUSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supplier_products_org_created_idx ON supplier_products(organization_id,created_at DESC);
CREATE INDEX IF NOT EXISTS supplier_products_public_idx ON supplier_products(status,category,created_at DESC);
ALTER TABLE supplier_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS supplier_products_read_scope ON supplier_products;
CREATE POLICY supplier_products_read_scope ON supplier_products FOR SELECT TO siteseva_app
USING (
  owner_user_id = nullif(current_setting('app.user_id',true),'')::uuid
  OR EXISTS (SELECT 1 FROM app_org_memberships m WHERE m.organization_id=supplier_products.organization_id AND m.user_id=nullif(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE')
  OR EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=nullif(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN')
);
DROP POLICY IF EXISTS supplier_products_insert_scope ON supplier_products;
CREATE POLICY supplier_products_insert_scope ON supplier_products FOR INSERT TO siteseva_app
WITH CHECK (
  owner_user_id = nullif(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=owner_user_id AND r.role_key='SUPPLIER')
  AND EXISTS (SELECT 1 FROM app_org_memberships m WHERE m.organization_id=supplier_products.organization_id AND m.user_id=owner_user_id AND m.membership_status='ACTIVE')
);
GRANT SELECT,INSERT ON supplier_products TO siteseva_app;
