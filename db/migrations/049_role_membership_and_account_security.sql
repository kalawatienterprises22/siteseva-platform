-- Roadmap 11: prevent users from changing their own organization memberships,
-- role grants, or security-sensitive account fields through direct runtime SQL.
-- Controlled registration and assignment SECURITY DEFINER functions remain the
-- only non-admin path for creating these records.

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_users_self_or_superadmin ON public.app_users;
CREATE POLICY app_users_read_scope ON public.app_users
  FOR SELECT TO siteseva_app
  USING (
    id = nullif(current_setting('app.user_id', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );
CREATE POLICY app_users_admin_insert ON public.app_users
  FOR INSERT TO siteseva_app
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_users_admin_update ON public.app_users
  FOR UPDATE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_users_admin_delete ON public.app_users
  FOR DELETE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true');

ALTER TABLE public.app_org_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_org_memberships FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_membership_self_or_superadmin ON public.app_org_memberships;
CREATE POLICY app_membership_read_scope ON public.app_org_memberships
  FOR SELECT TO siteseva_app
  USING (
    user_id = nullif(current_setting('app.user_id', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );
CREATE POLICY app_membership_admin_insert ON public.app_org_memberships
  FOR INSERT TO siteseva_app
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_membership_admin_update ON public.app_org_memberships
  FOR UPDATE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_membership_admin_delete ON public.app_org_memberships
  FOR DELETE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true');

ALTER TABLE public.app_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_user_roles_self_or_superadmin ON public.app_user_roles;
CREATE POLICY app_user_roles_read_scope ON public.app_user_roles
  FOR SELECT TO siteseva_app
  USING (
    user_id = nullif(current_setting('app.user_id', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );
CREATE POLICY app_user_roles_admin_insert ON public.app_user_roles
  FOR INSERT TO siteseva_app
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_user_roles_admin_update ON public.app_user_roles
  FOR UPDATE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY app_user_roles_admin_delete ON public.app_user_roles
  FOR DELETE TO siteseva_app
  USING (current_setting('app.is_super_admin', true) = 'true');

-- Authentication may update only failed-login counters through narrow guarded
-- functions. Ordinary account updates remain Super Admin-only.
CREATE OR REPLACE FUNCTION public.app_record_auth_failure(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF p_user_id IS NULL OR (
    nullif(current_setting('app.user_id', true), '')::uuid IS DISTINCT FROM p_user_id
    AND current_setting('app.is_super_admin', true) IS DISTINCT FROM 'true'
  ) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  UPDATE public.app_users
     SET failed_login_count = failed_login_count + 1,
         locked_until = CASE
           WHEN failed_login_count + 1 >= 8 THEN now() + interval '15 minutes'
           ELSE locked_until
         END,
         updated_at = now()
   WHERE id = p_user_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.app_reset_auth_failures(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF p_user_id IS NULL OR (
    nullif(current_setting('app.user_id', true), '')::uuid IS DISTINCT FROM p_user_id
    AND current_setting('app.is_super_admin', true) IS DISTINCT FROM 'true'
  ) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  UPDATE public.app_users
     SET failed_login_count = 0,
         locked_until = NULL,
         updated_at = now()
   WHERE id = p_user_id;
END;
$function$;

ALTER FUNCTION public.app_record_auth_failure(uuid) OWNER TO siteseva_owner;
ALTER FUNCTION public.app_reset_auth_failures(uuid) OWNER TO siteseva_owner;
REVOKE ALL ON FUNCTION public.app_record_auth_failure(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_reset_auth_failures(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_record_auth_failure(uuid) TO siteseva_app;
GRANT EXECUTE ON FUNCTION public.app_reset_auth_failures(uuid) TO siteseva_app;
