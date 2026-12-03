-- Private, sponsor-controlled Site Supervisor onboarding.
ALTER TABLE public.app_registration_requests
  DROP CONSTRAINT IF EXISTS app_registration_requests_check;
ALTER TABLE public.app_registration_requests
  ADD CONSTRAINT app_registration_requests_check CHECK (
    (
      requested_role NOT IN ('CONTRACTOR','LABOUR_CONTRACTOR')
      OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2
          AND gst_number IS NOT NULL
          AND gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
    )
    AND (
      requested_role NOT IN ('SUPPLIER','TRANSPORT_PROVIDER')
      OR (organization_name IS NOT NULL AND length(trim(organization_name)) >= 2)
    )
    AND (
      requested_role <> 'SITE_SUPERVISOR'
      OR organization_name IS NULL OR length(trim(organization_name)) >= 2
    )
  );

CREATE TABLE IF NOT EXISTS public.site_supervisor_sponsorships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.app_organizations(id) ON DELETE RESTRICT,
  sponsor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  sponsor_role_key text NOT NULL CHECK (sponsor_role_key IN ('MACHINE_OWNER','CONTRACTOR')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_site_supervisor_active_sponsor
  ON public.site_supervisor_sponsorships(supervisor_user_id) WHERE status='ACTIVE';
CREATE INDEX IF NOT EXISTS idx_site_supervisor_sponsor_org
  ON public.site_supervisor_sponsorships(organization_id,status);
REVOKE ALL ON public.site_supervisor_sponsorships FROM PUBLIC, siteseva_app;

CREATE OR REPLACE FUNCTION public.app_sponsor_site_supervisor(
  p_action text, p_assignment_id uuid, p_mobile text, p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
AS $function$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id',true),'')::uuid;
  v_assignment public.machine_assignments%ROWTYPE;
  v_role text;
  v_org uuid;
  v_request public.app_registration_requests%ROWTYPE;
  v_user uuid;
  v_old uuid;
  v_name text;
BEGIN
  IF v_actor IS NULL OR p_action NOT IN ('LOOKUP','APPROVE','REJECT') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  SELECT * INTO v_assignment FROM public.machine_assignments
   WHERE id=p_assignment_id AND status IN ('ACTIVE','PLANNED') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'assignment not found'; END IF;

  IF v_assignment.owner_user_id=v_actor AND EXISTS (
    SELECT 1 FROM public.app_user_roles ur JOIN public.app_roles r ON r.id=ur.role_id
    WHERE ur.user_id=v_actor AND ur.organization_id IN (
      SELECT organization_id FROM public.app_user_roles x JOIN public.app_roles xr ON xr.id=x.role_id
      WHERE x.user_id=v_actor AND xr.role_key='MACHINE_OWNER'
    ) AND r.role_key='MACHINE_OWNER'
  ) THEN
    v_role := 'MACHINE_OWNER';
    SELECT ur.organization_id INTO v_org FROM public.app_user_roles ur
      JOIN public.app_roles r ON r.id=ur.role_id AND r.role_key='MACHINE_OWNER'
      JOIN public.app_org_memberships m ON m.organization_id=ur.organization_id AND m.user_id=ur.user_id AND m.membership_status='ACTIVE'
      WHERE ur.user_id=v_actor ORDER BY ur.granted_at LIMIT 1;
  ELSIF v_assignment.contractor_organization_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.app_user_roles ur JOIN public.app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR'
    JOIN public.app_org_memberships m ON m.user_id=ur.user_id AND m.organization_id=ur.organization_id AND m.membership_status='ACTIVE'
    WHERE ur.user_id=v_actor AND ur.organization_id=v_assignment.contractor_organization_id
  ) THEN
    v_role := 'CONTRACTOR'; v_org := v_assignment.contractor_organization_id;
  ELSE
    RAISE EXCEPTION 'not allowed';
  END IF;
  IF v_org IS NULL THEN RAISE EXCEPTION 'sponsor organization missing'; END IF;

  IF p_action='LOOKUP' THEN
    SELECT * INTO v_request FROM public.app_registration_requests
      WHERE mobile_e164=p_mobile AND requested_role='SITE_SUPERVISOR' AND status='PENDING';
    IF NOT FOUND THEN RETURN jsonb_build_object('found',false); END IF;
    RETURN jsonb_build_object('found',true,'fullName',v_request.full_name,'mobile',v_request.mobile_e164,'createdAt',v_request.created_at);
  END IF;

  IF length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'reason required'; END IF;
  SELECT * INTO v_request FROM public.app_registration_requests
    WHERE mobile_e164=p_mobile AND requested_role='SITE_SUPERVISOR' AND status='PENDING' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found'; END IF;

  IF p_action='REJECT' THEN
    UPDATE public.app_registration_requests SET status='REJECTED',password_hash=NULL,reviewed_by=v_actor,reviewed_at=now()
      WHERE id=v_request.id;
    INSERT INTO public.app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
      VALUES(v_actor,v_role,'SITE_SUPERVISOR_REGISTRATION_REJECTED','REGISTRATION_REQUEST',v_request.id::text,'SUCCESS',
      jsonb_build_object('assignment_id',p_assignment_id,'organization_id',v_org,'reason',p_reason));
    RETURN jsonb_build_object('ok',true,'status','REJECTED');
  END IF;

  IF EXISTS (SELECT 1 FROM public.app_users WHERE mobile_e164=v_request.mobile_e164) THEN
    RAISE EXCEPTION 'mobile already registered';
  END IF;
  v_user := gen_random_uuid();
  INSERT INTO public.app_users(id,mobile_e164,display_name,password_hash,status,mfa_enabled)
    VALUES(v_user,v_request.mobile_e164,v_request.full_name,v_request.password_hash,'ACTIVE',false);
  INSERT INTO public.app_org_memberships(organization_id,user_id,membership_status)
    VALUES(v_org,v_user,'ACTIVE');
  INSERT INTO public.app_user_roles(user_id,role_id,organization_id,granted_by)
    SELECT v_user,id,v_org,v_actor FROM public.app_roles WHERE role_key='SITE_SUPERVISOR';
  INSERT INTO public.site_supervisor_sponsorships(supervisor_user_id,organization_id,sponsor_user_id,sponsor_role_key)
    VALUES(v_user,v_org,v_actor,v_role);
  v_old := v_assignment.supervisor_user_id;
  UPDATE public.machine_assignments SET supervisor_user_id=v_user,updated_at=now() WHERE id=p_assignment_id;
  UPDATE public.app_registration_requests SET status='APPROVED',password_hash=NULL,reviewed_by=v_actor,reviewed_at=now()
    WHERE id=v_request.id;
  INSERT INTO public.app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
    VALUES(v_actor,v_role,'SITE_SUPERVISOR_SPONSORED_AND_ASSIGNED','MACHINE_ASSIGNMENT',p_assignment_id::text,'SUCCESS',
    jsonb_build_object('supervisor_user_id',v_user,'organization_id',v_org,'registration_request_id',v_request.id,'previous_supervisor_user_id',v_old,'reason',p_reason));
  RETURN jsonb_build_object('ok',true,'status','APPROVED','userId',v_user,'name',v_request.full_name);
END;
$function$;
REVOKE ALL ON FUNCTION public.app_sponsor_site_supervisor(text,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_sponsor_site_supervisor(text,uuid,text,text) TO siteseva_app;
