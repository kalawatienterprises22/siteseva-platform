-- Harden assignment change audit records with explicit tenant and reviewer scope.
ALTER TABLE public.machine_assignment_change_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_assignment_change_audits FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.machine_assignment_change_audits FROM PUBLIC;
REVOKE ALL ON public.machine_assignment_change_audits FROM siteseva_app;
GRANT SELECT, INSERT ON public.machine_assignment_change_audits TO siteseva_app;
GRANT UPDATE (verification_status, reviewed_by, review_reason, reviewed_at)
  ON public.machine_assignment_change_audits TO siteseva_app;

DROP POLICY IF EXISTS assignment_change_audit_read_scope
  ON public.machine_assignment_change_audits;
CREATE POLICY assignment_change_audit_read_scope
  ON public.machine_assignment_change_audits
  FOR SELECT TO siteseva_app
  USING (
    current_setting('app.is_super_admin', true) = 'true'
    OR changed_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR supervisor_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR EXISTS (
      SELECT 1
      FROM public.machine_assignments a
      WHERE a.id = machine_assignment_change_audits.assignment_id
        AND (
          a.owner_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          OR a.driver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          OR a.supervisor_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          OR EXISTS (
            SELECT 1 FROM public.app_org_memberships m
            WHERE m.organization_id = a.contractor_organization_id
              AND m.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
              AND m.membership_status = 'ACTIVE'
          )
        )
    )
  );

DROP POLICY IF EXISTS assignment_change_audit_owner_insert
  ON public.machine_assignment_change_audits;
CREATE POLICY assignment_change_audit_owner_insert
  ON public.machine_assignment_change_audits
  FOR INSERT TO siteseva_app
  WITH CHECK (
    changed_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND (
      current_setting('app.is_super_admin', true) = 'true'
      OR EXISTS (
        SELECT 1 FROM public.machine_assignments a
        WHERE a.id = machine_assignment_change_audits.assignment_id
          AND a.owner_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND a.supervisor_user_id IS NOT DISTINCT FROM machine_assignment_change_audits.supervisor_user_id
          AND a.status IN ('ACTIVE', 'PLANNED')
      )
    )
  );

DROP POLICY IF EXISTS assignment_change_audit_supervisor_review
  ON public.machine_assignment_change_audits;
CREATE POLICY assignment_change_audit_supervisor_review
  ON public.machine_assignment_change_audits
  FOR UPDATE TO siteseva_app
  USING (
    verification_status = 'PENDING'
    AND (
      supervisor_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      OR current_setting('app.is_super_admin', true) = 'true'
    )
  )
  WITH CHECK (
    verification_status IN ('VERIFIED', 'REJECTED')
    AND reviewed_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND reviewed_at IS NOT NULL
  );
