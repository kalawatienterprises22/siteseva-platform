-- Private invitation and sponsorship data must be scoped to the logged-in recipient or sponsor.
ALTER TABLE public.site_supervisor_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_supervisor_invitations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_supervisor_invitations FROM PUBLIC, siteseva_app;
GRANT SELECT, INSERT ON public.site_supervisor_invitations TO siteseva_app;
GRANT UPDATE (supervisor_user_id, status, accepted_at, decision_reason, decided_at)
 ON public.site_supervisor_invitations TO siteseva_app;

DROP POLICY IF EXISTS supervisor_invitation_read_scope ON public.site_supervisor_invitations;
CREATE POLICY supervisor_invitation_read_scope ON public.site_supervisor_invitations
 FOR SELECT TO siteseva_app USING (
  sponsor_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  OR mobile_fingerprint = current_setting('app.mobile_fingerprint', true)
  OR current_setting('app.is_super_admin', true) = 'true'
 );
DROP POLICY IF EXISTS supervisor_invitation_sponsor_insert ON public.site_supervisor_invitations;
CREATE POLICY supervisor_invitation_sponsor_insert ON public.site_supervisor_invitations
 FOR INSERT TO siteseva_app WITH CHECK (
  sponsor_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND EXISTS (SELECT 1 FROM public.app_org_memberships m
   WHERE m.organization_id = site_supervisor_invitations.organization_id
    AND m.user_id = sponsor_user_id AND m.membership_status = 'ACTIVE')
  AND (
   EXISTS (SELECT 1 FROM public.machine_assignments a
    WHERE a.id = assignment_id AND a.owner_user_id = sponsor_user_id
     AND a.status IN ('ACTIVE','PLANNED'))
   OR EXISTS (SELECT 1 FROM public.machine_assignments a
    WHERE a.id = assignment_id AND a.contractor_organization_id = organization_id
     AND a.status IN ('ACTIVE','PLANNED'))
  )
 );
DROP POLICY IF EXISTS supervisor_invitation_recipient_accept ON public.site_supervisor_invitations;
CREATE POLICY supervisor_invitation_recipient_accept ON public.site_supervisor_invitations
 FOR UPDATE TO siteseva_app
 USING (status='PENDING' AND expires_at>now()
  AND mobile_fingerprint=current_setting('app.mobile_fingerprint',true))
 WITH CHECK (status='ACCEPTED'
  AND supervisor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND mobile_fingerprint=current_setting('app.mobile_fingerprint',true));
DROP POLICY IF EXISTS supervisor_invitation_sponsor_decide ON public.site_supervisor_invitations;
CREATE POLICY supervisor_invitation_sponsor_decide ON public.site_supervisor_invitations
 FOR UPDATE TO siteseva_app
 USING (sponsor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND status='ACCEPTED' AND expires_at>now())
 WITH CHECK (sponsor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND status IN ('APPROVED','REJECTED') AND decided_at IS NOT NULL);

ALTER TABLE public.site_supervisor_sponsorships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_supervisor_sponsorships FROM PUBLIC, siteseva_app;
GRANT SELECT, INSERT ON public.site_supervisor_sponsorships TO siteseva_app;
DROP POLICY IF EXISTS supervisor_sponsorship_read_scope ON public.site_supervisor_sponsorships;
CREATE POLICY supervisor_sponsorship_read_scope ON public.site_supervisor_sponsorships
 FOR SELECT TO siteseva_app USING (
  sponsor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR supervisor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR current_setting('app.is_super_admin',true)='true'
 );
DROP POLICY IF EXISTS supervisor_sponsorship_sponsor_insert ON public.site_supervisor_sponsorships;
CREATE POLICY supervisor_sponsorship_sponsor_insert ON public.site_supervisor_sponsorships
 FOR INSERT TO siteseva_app WITH CHECK (
  sponsor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM public.app_org_memberships m
   WHERE m.organization_id=site_supervisor_sponsorships.organization_id
    AND m.user_id=sponsor_user_id AND m.membership_status='ACTIVE')
  AND EXISTS (SELECT 1 FROM public.app_user_roles ur
   JOIN public.app_roles r ON r.id=ur.role_id
   WHERE ur.user_id=sponsor_user_id AND ur.organization_id=site_supervisor_sponsorships.organization_id
    AND r.role_key=sponsor_role_key)
 );
