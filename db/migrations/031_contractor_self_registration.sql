-- Contractor self-registration: GSTIN format + uniqueness gate, without manual Super Admin approval.
-- Other registration roles continue through the existing review queue.

DROP POLICY IF EXISTS registration_request_system_insert ON public.app_registration_requests;
CREATE POLICY registration_request_system_insert ON public.app_registration_requests
 FOR INSERT TO siteseva_app
 WITH CHECK (current_setting('app.is_super_admin',true)='true');

CREATE OR REPLACE FUNCTION public.app_register_contractor(
 p_full_name text,
 p_mobile_e164 text,
 p_password_hash text,
 p_organization_name text,
 p_gst_number text,
 p_ip_fingerprint text
)
RETURNS TABLE(created_user_id uuid, created_organization_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public
AS $function$
DECLARE
 v_user_id uuid := gen_random_uuid();
 v_organization_id uuid;
 v_role_id uuid;
BEGIN
 IF p_full_name IS NULL OR length(btrim(p_full_name)) NOT BETWEEN 2 AND 120
    OR p_mobile_e164 IS NULL OR p_mobile_e164 !~ '^\+[1-9][0-9]{7,14}$'
    OR p_password_hash IS NULL OR p_password_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
    OR p_organization_name IS NULL OR length(btrim(p_organization_name)) NOT BETWEEN 2 AND 160
    OR p_gst_number IS NULL OR p_gst_number !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
    OR p_ip_fingerprint IS NULL OR p_ip_fingerprint !~ '^[0-9a-f]{64}$' THEN
   RAISE EXCEPTION 'INVALID_CONTRACTOR_REGISTRATION';
 END IF;

 PERFORM set_config('app.user_id',v_user_id::text,true);
 PERFORM set_config('app.is_super_admin','true',true);
 PERFORM set_config('app.registration_ip_fingerprint',p_ip_fingerprint,true);

 IF EXISTS(SELECT 1 FROM public.app_users u WHERE u.mobile_e164=p_mobile_e164)
    OR EXISTS(SELECT 1 FROM public.app_registration_requests r WHERE r.mobile_e164=p_mobile_e164) THEN
   RAISE EXCEPTION 'MOBILE_ALREADY_USED';
 END IF;
 IF EXISTS(SELECT 1 FROM public.app_organizations o WHERE o.gst_number=p_gst_number) THEN
   RAISE EXCEPTION 'GSTIN_ALREADY_USED';
 END IF;

 SELECT id INTO v_role_id FROM public.app_roles WHERE role_key='CONTRACTOR';
 IF v_role_id IS NULL THEN RAISE EXCEPTION 'CONTRACTOR_ROLE_MISSING'; END IF;

 INSERT INTO public.app_users(id,mobile_e164,display_name,password_hash,status,mfa_enabled)
 VALUES(v_user_id,p_mobile_e164,btrim(p_full_name),p_password_hash,'ACTIVE',false);

 INSERT INTO public.app_organizations(name,organization_type,status,gst_number,verification_status,business_phone)
 VALUES(btrim(p_organization_name),'CONTRACTOR','ACTIVE',p_gst_number,'PENDING',p_mobile_e164)
 RETURNING id INTO v_organization_id;

 INSERT INTO public.app_org_memberships(organization_id,user_id,membership_status)
 VALUES(v_organization_id,v_user_id,'ACTIVE');

 INSERT INTO public.app_user_roles(user_id,role_id,organization_id,granted_by)
 VALUES(v_user_id,v_role_id,v_organization_id,NULL);

 INSERT INTO public.worker_profiles(user_id,organization_id,worker_type,full_name,phone,verification_status)
 VALUES(v_user_id,v_organization_id,'CONTRACTOR',btrim(p_full_name),p_mobile_e164,'PENDING');

 INSERT INTO public.app_registration_requests(
  full_name,mobile_e164,requested_role,organization_name,gst_number,password_hash,
  ip_fingerprint,status,reviewed_by,reviewed_at
 ) VALUES(
  btrim(p_full_name),p_mobile_e164,'CONTRACTOR',btrim(p_organization_name),p_gst_number,
  NULL,p_ip_fingerprint,'APPROVED',NULL,now()
 );

 INSERT INTO public.app_audit_logs(
  actor_user_id,actor_role_key,action,target_type,target_id,outcome,details
 ) VALUES(
  v_user_id,'CONTRACTOR','CONTRACTOR_SELF_REGISTERED','USER',v_user_id::text,'SUCCESS',
  jsonb_build_object('organization_id',v_organization_id,'gst_verification','PENDING')
 );

 PERFORM set_config('app.is_super_admin','false',true);
 RETURN QUERY SELECT v_user_id,v_organization_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.app_register_contractor(text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_register_contractor(text,text,text,text,text,text) TO siteseva_app;
