-- Permit only verified Super Admin accounts to moderate supplier products.
DROP POLICY IF EXISTS supplier_products_admin_review ON supplier_products;
CREATE POLICY supplier_products_admin_review ON supplier_products FOR UPDATE TO siteseva_app
USING (EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=nullif(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN'))
WITH CHECK (EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=nullif(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN'));
GRANT UPDATE ON supplier_products TO siteseva_app;
