-- SITE SEVA transport-provider and internal operations roles. Additive only.
INSERT INTO app_roles(role_key,label) VALUES
 ('TRANSPORT_PROVIDER','Transport Service Provider'),
 ('STAFF','Staff / Operations')
ON CONFLICT (role_key) DO NOTHING;

ALTER TABLE app_registration_requests DROP CONSTRAINT IF EXISTS app_registration_requests_requested_role_check;
ALTER TABLE app_registration_requests ADD CONSTRAINT app_registration_requests_requested_role_check
CHECK (requested_role = ANY (ARRAY['CONTRACTOR','LABOUR_CONTRACTOR','MACHINE_OWNER','DRIVER','OPERATOR','PUBLIC_USER','SUPPLIER','TRANSPORT_PROVIDER']));

ALTER TABLE app_registration_requests DROP CONSTRAINT IF EXISTS app_registration_requests_check;
ALTER TABLE app_registration_requests ADD CONSTRAINT app_registration_requests_check
CHECK (
  (requested_role NOT IN ('CONTRACTOR','LABOUR_CONTRACTOR') OR
    (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2 AND gst_number IS NOT NULL AND gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'))
  AND
  (requested_role NOT IN ('SUPPLIER','TRANSPORT_PROVIDER') OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2))
);