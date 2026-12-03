-- Allow Site Supervisor self-registration through the existing Super Admin review queue.
ALTER TABLE public.app_registration_requests
  DROP CONSTRAINT IF EXISTS app_registration_requests_requested_role_check;
ALTER TABLE public.app_registration_requests
  ADD CONSTRAINT app_registration_requests_requested_role_check
  CHECK (requested_role IN ('CONTRACTOR','LABOUR_CONTRACTOR','MACHINE_OWNER','DRIVER','OPERATOR','PUBLIC_USER','SUPPLIER','TRANSPORT_PROVIDER','SITE_SUPERVISOR'));

ALTER TABLE public.app_registration_requests
  DROP CONSTRAINT IF EXISTS app_registration_requests_check;
ALTER TABLE public.app_registration_requests
  ADD CONSTRAINT app_registration_requests_check
  CHECK (
    (
      requested_role NOT IN ('CONTRACTOR','LABOUR_CONTRACTOR')
      OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2
          AND gst_number IS NOT NULL
          AND gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
    )
    AND (
      requested_role NOT IN ('SUPPLIER','TRANSPORT_PROVIDER','SITE_SUPERVISOR')
      OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2)
    )
  );
