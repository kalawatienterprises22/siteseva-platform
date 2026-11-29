-- SITE SEVA Preview: allow machine owners to read work logs for their own machines only.
DROP POLICY IF EXISTS worklog_read ON public.work_logs;
CREATE POLICY worklog_read ON public.work_logs FOR SELECT TO siteseva_app
USING (
  EXISTS (
    SELECT 1 FROM public.app_org_memberships m
    WHERE m.organization_id = work_logs.organization_id
      AND m.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND m.membership_status = 'ACTIVE'
  )
  OR EXISTS (
    SELECT 1 FROM public.app_user_roles ur
    JOIN public.app_roles r ON r.id = ur.role_id
    WHERE ur.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND r.role_key = 'SUPER_ADMIN'
  )
  OR EXISTS (
    SELECT 1 FROM public.marketplace_listings l
    WHERE l.id = work_logs.equipment_listing_id
      AND l.owner_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  )
);
