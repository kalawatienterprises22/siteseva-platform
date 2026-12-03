-- Approved supplier products are publicly discoverable in the matching marketplace categories.
DROP POLICY IF EXISTS supplier_products_public_approved ON public.supplier_products;
CREATE POLICY supplier_products_public_approved ON public.supplier_products
 FOR SELECT TO siteseva_app USING (status='APPROVED');
