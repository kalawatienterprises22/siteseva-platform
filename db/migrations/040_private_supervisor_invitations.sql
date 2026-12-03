-- Private invitation flow for adding a Supervisor role to an existing account.
CREATE TABLE IF NOT EXISTS public.site_supervisor_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE RESTRICT,
 mobile_fingerprint text NOT NULL CHECK (mobile_fingerprint ~ '^[0-9a-f]{64}$'),
 supervisor_user_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
 organization_id uuid NOT NULL REFERENCES public.app_organizations(id) ON DELETE RESTRICT,
 sponsor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 sponsor_role_key text NOT NULL CHECK (sponsor_role_key IN ('MACHINE_OWNER','CONTRACTOR')),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','APPROVED','REJECTED','REVOKED','EXPIRED')),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '7 days'),
 accepted_at timestamptz, decided_at timestamptz, decision_reason text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_supervisor_invite_recipient ON public.site_supervisor_invitations(mobile_fingerprint,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_supervisor_invite_sponsor ON public.site_supervisor_invitations(sponsor_user_id,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_supervisor_invite_pending_assignment_mobile ON public.site_supervisor_invitations(assignment_id,mobile_fingerprint) WHERE status IN ('PENDING','ACCEPTED');
REVOKE ALL ON public.site_supervisor_invitations FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON public.site_supervisor_invitations TO siteseva_app;
-- The application backend enforces sponsor scope before touching this private audit relation.
GRANT SELECT,INSERT,UPDATE ON public.site_supervisor_sponsorships TO siteseva_app;
