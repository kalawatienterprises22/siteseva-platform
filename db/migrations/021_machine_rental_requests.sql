-- SITE SEVA Preview: owner-approved machine rental request workflow.
-- The table is intentionally separate from machine_assignments: no assignment exists until owner accepts.
CREATE TABLE IF NOT EXISTS public.machine_rental_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE RESTRICT,
 owner_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 contractor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 contractor_organization_id uuid NOT NULL REFERENCES public.app_organizations(id) ON DELETE RESTRICT,
 project_id uuid NOT NULL REFERENCES public.contractor_projects(id) ON DELETE RESTRICT,
 site_name text NOT NULL CHECK (length(trim(site_name)) BETWEEN 2 AND 160),
 site_location text NOT NULL CHECK (length(trim(site_location)) BETWEEN 2 AND 240),
 start_date date,
 end_date date,
 message text NOT NULL DEFAULT '' CHECK (length(message) <= 1000),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
 decision_note text,
 assignment_id uuid REFERENCES public.machine_assignments(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 responded_at timestamptz,
 CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS machine_rental_requests_owner_idx ON public.machine_rental_requests(owner_user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS machine_rental_requests_contractor_idx ON public.machine_rental_requests(contractor_user_id,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS machine_rental_requests_one_pending_per_listing_idx ON public.machine_rental_requests(listing_id) WHERE status='PENDING';
ALTER TABLE public.machine_rental_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_rental_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.machine_rental_requests FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON public.machine_rental_requests TO siteseva_app;
CREATE POLICY machine_rental_request_read_scope ON public.machine_rental_requests FOR SELECT TO siteseva_app USING (contractor_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid OR owner_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid OR EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN'));
CREATE POLICY machine_rental_request_insert_scope ON public.machine_rental_requests FOR INSERT TO siteseva_app WITH CHECK (contractor_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND status='PENDING' AND assignment_id IS NULL AND EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id JOIN app_org_memberships m ON m.user_id=ur.user_id AND m.organization_id=ur.organization_id WHERE ur.user_id=contractor_user_id AND ur.organization_id=contractor_organization_id AND r.role_key='CONTRACTOR' AND m.membership_status='ACTIVE') AND EXISTS (SELECT 1 FROM marketplace_listings l WHERE l.id=machine_rental_requests.listing_id AND l.owner_user_id=machine_rental_requests.owner_user_id AND l.status='APPROVED' AND l.listing_type='RENT' AND l.availability_status='AVAILABLE' AND l.owner_user_id<>machine_rental_requests.contractor_user_id));
CREATE POLICY machine_rental_request_owner_decision ON public.machine_rental_requests FOR UPDATE TO siteseva_app USING (owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND status='PENDING') WITH CHECK (owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND status IN ('ACCEPTED','REJECTED'));
