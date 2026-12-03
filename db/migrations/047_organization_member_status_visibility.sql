-- Let an organization member see their own suspended organization status, while
-- keeping all other suspended organizations private.
DROP POLICY IF EXISTS organization_active_read ON public.app_organizations;
CREATE POLICY organization_active_read ON public.app_organizations
 FOR SELECT TO siteseva_app
 USING (
  status='ACTIVE'
  OR current_setting('app.is_super_admin',true)='true'
  OR EXISTS (
   SELECT 1 FROM public.app_org_memberships m
   WHERE m.organization_id=app_organizations.id
    AND m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
    AND m.membership_status='ACTIVE'
  )
 );
