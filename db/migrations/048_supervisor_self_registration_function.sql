-- Version the Supervisor self-registration function in the migration history.
-- It creates only a PUBLIC_USER base account; SITE_SUPERVISOR is granted only
-- after the private Owner/Contractor sponsorship workflow completes.
CREATE OR REPLACE FUNCTION public.app_register_site_supervisor(
 p_full_name text,
 p_mobile_e164 text,
 p_password_hash text,
 p_ip_fingerprint text
)
RETURNS TABLE(created_user_id uuid, converted_request_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 v_user_id uuid := gen_random_uuid();
 v_company_id uuid;
 v_public_role_id uuid;
 v_request_id uuid;
BEGIN
 IF p_full_name IS NULL OR length(btrim(p_full_name)) NOT BETWEEN 2 AND 120
 OR p_mobile_e164 IS NULL OR p_mobile_e164 !~ '^\+[1-9][0-9]{7,14}$'
 OR p_password_hash IS NULL OR p_password_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
 OR p_ip_fingerprint IS NULL OR p_ip_fingerprint !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'INVALID_SUPERVISOR_REGISTRATION';
 END IF;

 PERFORM set_config('app.user_id',v_user_id::text,true);
 PERFORM set_config('app.is_super_admin','true',true);
 PERFORM set_config('app.registration_ip_fingerprint',p_ip_fingerprint,true);

 IF EXISTS(SELECT 1 FROM public.app_users WHERE mobile_e164=p_mobile_e164) THEN
  RAISE EXCEPTION 'MOBILE_ALREADY_USED';
 END IF;

 SELECT id INTO v_company_id
 FROM public.app_organizations
 WHERE organization_type='COMPANY' AND status='ACTIVE'
 ORDER BY created_at LIMIT 1;
 IF v_company_id IS NULL THEN RAISE EXCEPTION 'COMPANY_ORGANIZATION_MISSING'; END IF;

 SELECT id INTO v_public_role_id FROM public.app_roles WHERE role_key='PUBLIC_USER';
 IF v_public_role_id IS NULL THEN RAISE EXCEPTION 'PUBLIC_USER_ROLE_MISSING'; END IF;

 SELECT id INTO v_request_id
 FROM public.app_registration_requests
 WHERE mobile_e164=p_mobile_e164 AND requested_role='SITE_SUPERVISOR' AND status='PENDING'
 FOR UPDATE;

 INSERT INTO public.app_users(id,mobile_e164,display_name,password_hash,status,mfa_enabled)
 VALUES(v_user_id,p_mobile_e164,btrim(p_full_name),p_password_hash,'ACTIVE',false);

 INSERT INTO public.app_org_memberships(organization_id,user_id,membership_status)
 VALUES(v_company_id,v_user_id,'ACTIVE');

 INSERT INTO public.app_user_roles(user_id,role_id,organization_id,granted_by)
 VALUES(v_user_id,v_public_role_id,v_company_id,NULL);

 IF v_request_id IS NOT NULL THEN
  UPDATE public.app_registration_requests
  SET full_name=btrim(p_full_name),password_hash=NULL,ip_fingerprint=p_ip_fingerprint,
      status='APPROVED',reviewed_by=NULL,reviewed_at=now()
  WHERE id=v_request_id;
 ELSE
  INSERT INTO public.app_registration_requests(
   full_name,mobile_e164,requested_role,organization_name,gst_number,password_hash,
   ip_fingerprint,status,reviewed_by,reviewed_at
  )
  VALUES(
   btrim(p_full_name),p_mobile_e164,'SITE_SUPERVISOR',NULL,NULL,NULL,
   p_ip_fingerprint,'APPROVED',NULL,now()
  ) RETURNING id INTO v_request_id;
 END IF;

 INSERT INTO public.app_audit_logs(
  actor_user_id,actor_role_key,action,target_type,target_id,outcome,details
 )
 VALUES(
  NULL,'SYSTEM','SITE_SUPERVISOR_SELF_REGISTERED_BASE_ACCOUNT_CREATED','USER',
  v_user_id::text,'SUCCESS',
  jsonb_build_object(
   'registration_request_id',v_request_id,
   'base_role','PUBLIC_USER',
   'supervisor_role_pending_sponsor_approval',true
  )
 );

 RETURN QUERY SELECT v_user_id,v_request_id;
END;
$function$;

ALTER FUNCTION public.app_register_site_supervisor(text,text,text,text) OWNER TO siteseva_owner;
REVOKE ALL ON FUNCTION public.app_register_site_supervisor(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_register_site_supervisor(text,text,text,text) TO siteseva_app;
