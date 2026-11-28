-- Allow supplier organization registration; contractor GST requirement remains unchanged.
ALTER TABLE app_registration_requests DROP CONSTRAINT IF EXISTS app_registration_requests_requested_role_check;
ALTER TABLE app_registration_requests ADD CONSTRAINT app_registration_requests_requested_role_check
CHECK (requested_role = ANY (ARRAY['CONTRACTOR','LABOUR_CONTRACTOR','MACHINE_OWNER','DRIVER','OPERATOR','PUBLIC_USER','SUPPLIER']));
ALTER TABLE app_registration_requests DROP CONSTRAINT IF EXISTS app_registration_requests_check;
ALTER TABLE app_registration_requests ADD CONSTRAINT app_registration_requests_check
CHECK (
  (requested_role NOT IN ('CONTRACTOR','LABOUR_CONTRACTOR') OR
    (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2 AND gst_number IS NOT NULL AND gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'))
  AND
  (requested_role <> 'SUPPLIER' OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2))
);
