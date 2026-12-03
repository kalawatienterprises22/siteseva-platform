-- Keep bootstrap secrets behind a short-lived, server-set transaction context.
ALTER TABLE public.app_admin_bootstrap_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_admin_bootstrap_pending FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_admin_bootstrap_pending FROM PUBLIC, siteseva_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_admin_bootstrap_pending TO siteseva_app;
DROP POLICY IF EXISTS bootstrap_pending_server_only ON public.app_admin_bootstrap_pending;
CREATE POLICY bootstrap_pending_server_only ON public.app_admin_bootstrap_pending
 FOR ALL TO siteseva_app
 USING (current_setting('app.bootstrap_access',true)='true')
 WITH CHECK (current_setting('app.bootstrap_access',true)='true');

ALTER TABLE public.app_bootstrap_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_bootstrap_state FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_bootstrap_state FROM PUBLIC, siteseva_app;
GRANT SELECT, UPDATE ON public.app_bootstrap_state TO siteseva_app;
DROP POLICY IF EXISTS bootstrap_state_server_only ON public.app_bootstrap_state;
CREATE POLICY bootstrap_state_server_only ON public.app_bootstrap_state
 FOR ALL TO siteseva_app
 USING (current_setting('app.bootstrap_access',true)='true')
 WITH CHECK (current_setting('app.bootstrap_access',true)='true');

-- Login-attempt fingerprints are accessible only through narrow SECURITY DEFINER helpers.
CREATE OR REPLACE FUNCTION public.app_login_rate_count(p_identifier_fingerprint text,p_ip_fingerprint text)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $function$
 SELECT count(*)::integer
 FROM public.app_login_attempts
 WHERE attempted_at > now() - interval '15 minutes'
  AND (identifier_fingerprint=p_identifier_fingerprint OR ip_fingerprint=p_ip_fingerprint);
$function$;

CREATE OR REPLACE FUNCTION public.app_record_login_attempt(p_identifier_fingerprint text,p_ip_fingerprint text,p_succeeded boolean)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $function$
 INSERT INTO public.app_login_attempts(identifier_fingerprint,ip_fingerprint,succeeded)
 VALUES(p_identifier_fingerprint,p_ip_fingerprint,p_succeeded);
$function$;

REVOKE ALL ON public.app_login_attempts FROM PUBLIC, siteseva_app;
REVOKE ALL ON FUNCTION public.app_login_rate_count(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_record_login_attempt(text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_login_rate_count(text,text) TO siteseva_app;
GRANT EXECUTE ON FUNCTION public.app_record_login_attempt(text,text,boolean) TO siteseva_app;

-- Active organization names are public marketplace metadata; mutations remain Super Admin only.
ALTER TABLE public.app_organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS organization_active_read ON public.app_organizations;
CREATE POLICY organization_active_read ON public.app_organizations
 FOR SELECT TO siteseva_app
 USING (status='ACTIVE' OR current_setting('app.is_super_admin',true)='true');
DROP POLICY IF EXISTS organization_superadmin_insert ON public.app_organizations;
CREATE POLICY organization_superadmin_insert ON public.app_organizations
 FOR INSERT TO siteseva_app
 WITH CHECK (current_setting('app.is_super_admin',true)='true');
DROP POLICY IF EXISTS organization_superadmin_update ON public.app_organizations;
CREATE POLICY organization_superadmin_update ON public.app_organizations
 FOR UPDATE TO siteseva_app
 USING (current_setting('app.is_super_admin',true)='true')
 WITH CHECK (current_setting('app.is_super_admin',true)='true');
DROP POLICY IF EXISTS organization_superadmin_delete ON public.app_organizations;
CREATE POLICY organization_superadmin_delete ON public.app_organizations
 FOR DELETE TO siteseva_app
 USING (current_setting('app.is_super_admin',true)='true');
