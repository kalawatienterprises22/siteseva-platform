-- SITE SEVA Preview: owner-to-driver assignment request and driver consent workflow.
CREATE TABLE IF NOT EXISTS public.machine_driver_assignment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_listing_id uuid NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  driver_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  site_name text NOT NULL CHECK (length(trim(site_name)) BETWEEN 2 AND 160),
  site_location text NOT NULL CHECK (length(trim(site_location)) BETWEEN 2 AND 240),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
  decision_note text,
  assignment_id uuid REFERENCES public.machine_assignments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CHECK ((status = 'ACCEPTED' AND assignment_id IS NOT NULL) OR (status <> 'ACCEPTED' AND assignment_id IS NULL))
);
CREATE INDEX IF NOT EXISTS machine_driver_requests_owner_idx ON public.machine_driver_assignment_requests(owner_user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS machine_driver_requests_driver_idx ON public.machine_driver_assignment_requests(driver_user_id,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS machine_driver_requests_one_pending_idx ON public.machine_driver_assignment_requests(machine_listing_id) WHERE status='PENDING';
ALTER TABLE public.machine_driver_assignment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_driver_assignment_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.machine_driver_assignment_requests FROM PUBLIC;
GRANT SELECT ON public.machine_driver_assignment_requests TO siteseva_app;
DROP POLICY IF EXISTS machine_driver_requests_read_scope ON public.machine_driver_assignment_requests;
CREATE POLICY machine_driver_requests_read_scope ON public.machine_driver_assignment_requests FOR SELECT TO siteseva_app
USING (owner_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid OR driver_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE OR REPLACE FUNCTION public.app_create_machine_driver_request(
  p_listing_id uuid,p_driver_user_id uuid,p_site_name text,p_site_location text,p_starts_at timestamptz,p_ends_at timestamptz
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_actor uuid; v_request uuid; v_owner uuid;
BEGIN
  v_actor := NULLIF(current_setting('app.user_id',true),'')::uuid;
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.app_users u WHERE u.id=v_actor AND u.status='ACTIVE')
     OR NOT EXISTS (SELECT 1 FROM public.app_user_roles ur JOIN public.app_roles r ON r.id=ur.role_id WHERE ur.user_id=v_actor AND r.role_key='MACHINE_OWNER') THEN
    RAISE EXCEPTION 'OWNER_NOT_AUTHORIZED';
  END IF;
  IF p_driver_user_id=v_actor THEN RAISE EXCEPTION 'INVALID_DRIVER'; END IF;
  IF p_site_name IS NULL OR length(trim(p_site_name)) NOT BETWEEN 2 AND 160 OR p_site_location IS NULL OR length(trim(p_site_location)) NOT BETWEEN 2 AND 240 THEN
    RAISE EXCEPTION 'INVALID_SITE';
  END IF;
  IF p_ends_at IS NOT NULL AND p_ends_at < COALESCE(p_starts_at,now()) THEN RAISE EXCEPTION 'INVALID_DATES'; END IF;
  SELECT owner_user_id INTO v_owner FROM public.marketplace_listings WHERE id=p_listing_id AND owner_user_id=v_actor AND status='APPROVED' AND availability_status='AVAILABLE' FOR UPDATE;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'MACHINE_NOT_OWNED_OR_APPROVED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_users u JOIN public.app_user_roles ur ON ur.user_id=u.id JOIN public.app_roles r ON r.id=ur.role_id WHERE u.id=p_driver_user_id AND u.status='ACTIVE' AND r.role_key='DRIVER') THEN
    RAISE EXCEPTION 'DRIVER_NOT_ACTIVE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.machine_listing_id=p_listing_id AND a.status IN ('ACTIVE','PLANNED')) THEN RAISE EXCEPTION 'MACHINE_ALREADY_ASSIGNED'; END IF;
  INSERT INTO public.machine_driver_assignment_requests(machine_listing_id,owner_user_id,driver_user_id,site_name,site_location,starts_at,ends_at)
  VALUES(p_listing_id,v_actor,p_driver_user_id,trim(p_site_name),trim(p_site_location),COALESCE(p_starts_at,now()),p_ends_at)
  RETURNING id INTO v_request;
  RETURN v_request;
END $$;
CREATE OR REPLACE FUNCTION public.app_decide_machine_driver_request(p_request_id uuid,p_decision text,p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_actor uuid; v_req public.machine_driver_assignment_requests%ROWTYPE; v_assignment uuid; v_status text; v_listing_owner uuid;
BEGIN
  v_actor := NULLIF(current_setting('app.user_id',true),'')::uuid;
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.app_users u WHERE u.id=v_actor AND u.status='ACTIVE') THEN RAISE EXCEPTION 'ACTOR_NOT_ACTIVE'; END IF;
  IF p_decision NOT IN ('ACCEPT','REJECT','CANCEL') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  SELECT * INTO v_req FROM public.machine_driver_assignment_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status <> 'PENDING' THEN RAISE EXCEPTION 'REQUEST_NOT_PENDING'; END IF;
  IF p_decision IN ('ACCEPT','REJECT') AND v_req.driver_user_id <> v_actor THEN RAISE EXCEPTION 'DRIVER_NOT_AUTHORIZED'; END IF;
  IF p_decision='CANCEL' AND v_req.owner_user_id <> v_actor THEN RAISE EXCEPTION 'OWNER_NOT_AUTHORIZED'; END IF;
  IF p_decision='REJECT' AND length(trim(COALESCE(p_note,''))) < 3 THEN RAISE EXCEPTION 'DECISION_NOTE_REQUIRED'; END IF;
  IF p_decision='ACCEPT' THEN
    SELECT owner_user_id INTO v_listing_owner FROM public.marketplace_listings WHERE id=v_req.machine_listing_id AND owner_user_id=v_req.owner_user_id AND status='APPROVED' AND availability_status='AVAILABLE' FOR UPDATE;
    IF v_listing_owner IS NULL THEN RAISE EXCEPTION 'MACHINE_NOT_AVAILABLE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.app_user_roles ur JOIN public.app_roles r ON r.id=ur.role_id JOIN public.app_users u ON u.id=ur.user_id WHERE ur.user_id=v_actor AND r.role_key='DRIVER' AND u.status='ACTIVE') THEN RAISE EXCEPTION 'DRIVER_NOT_ACTIVE'; END IF;
    IF EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.machine_listing_id=v_req.machine_listing_id AND a.status IN ('ACTIVE','PLANNED')) THEN RAISE EXCEPTION 'MACHINE_ALREADY_ASSIGNED'; END IF;
    INSERT INTO public.machine_assignments(machine_listing_id,owner_user_id,driver_user_id,site_name,site_location,starts_at,ends_at,status)
    VALUES(v_req.machine_listing_id,v_req.owner_user_id,v_req.driver_user_id,v_req.site_name,v_req.site_location,v_req.starts_at,v_req.ends_at,CASE WHEN v_req.starts_at>now() THEN 'PLANNED' ELSE 'ACTIVE' END)
    RETURNING id INTO v_assignment;
    UPDATE public.machine_driver_assignment_requests SET status='ACCEPTED',assignment_id=v_assignment,responded_at=now(),decision_note=NULL WHERE id=p_request_id;
    RETURN v_assignment;
  END IF;
  v_status := CASE WHEN p_decision='REJECT' THEN 'REJECTED' ELSE 'CANCELLED' END;
  UPDATE public.machine_driver_assignment_requests SET status=v_status,responded_at=now(),decision_note=left(trim(COALESCE(p_note,'')),1000) WHERE id=p_request_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.app_create_machine_driver_request(uuid,uuid,text,text,timestamptz,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_decide_machine_driver_request(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_create_machine_driver_request(uuid,uuid,text,text,timestamptz,timestamptz) TO siteseva_app;
GRANT EXECUTE ON FUNCTION public.app_decide_machine_driver_request(uuid,text,text) TO siteseva_app;

CREATE OR REPLACE FUNCTION public.app_list_assignable_drivers()
RETURNS TABLE(driver_user_id uuid,display_name text,full_name text,worker_type text,experience_years numeric,skills text[],service_area text,verification_status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_actor uuid;
BEGIN
 v_actor := NULLIF(current_setting('app.user_id',true),'')::uuid;
 IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.app_users u JOIN public.app_user_roles ur ON ur.user_id=u.id JOIN public.app_roles r ON r.id=ur.role_id WHERE u.id=v_actor AND u.status='ACTIVE' AND r.role_key='MACHINE_OWNER') THEN
  RAISE EXCEPTION 'OWNER_NOT_AUTHORIZED';
 END IF;
 RETURN QUERY
 SELECT u.id,u.display_name,wp.full_name,wp.worker_type,wp.experience_years,wp.skills,wp.service_area,wp.verification_status
 FROM public.app_users u
 JOIN public.app_user_roles ur ON ur.user_id=u.id
 JOIN public.app_roles r ON r.id=ur.role_id AND r.role_key='DRIVER'
 LEFT JOIN public.worker_profiles wp ON wp.user_id=u.id
 WHERE u.status='ACTIVE' AND u.id<>v_actor
 ORDER BY CASE WHEN wp.verification_status='VERIFIED' THEN 0 ELSE 1 END,COALESCE(wp.full_name,u.display_name);
END $$;
REVOKE ALL ON FUNCTION public.app_list_assignable_drivers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_list_assignable_drivers() TO siteseva_app;

CREATE OR REPLACE FUNCTION public.app_list_machine_driver_requests()
RETURNS TABLE(id uuid,machine_listing_id uuid,owner_user_id uuid,driver_user_id uuid,site_name text,site_location text,starts_at timestamptz,ends_at timestamptz,status text,decision_note text,created_at timestamptz,machine_title text,owner_name text,driver_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_actor uuid;
BEGIN
 v_actor := NULLIF(current_setting('app.user_id',true),'')::uuid;
 IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.app_users u WHERE u.id=v_actor AND u.status='ACTIVE') THEN RAISE EXCEPTION 'ACTOR_NOT_ACTIVE'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.app_user_roles ur JOIN public.app_roles r ON r.id=ur.role_id WHERE ur.user_id=v_actor AND r.role_key IN ('MACHINE_OWNER','DRIVER')) THEN RAISE EXCEPTION 'ROLE_NOT_ALLOWED'; END IF;
 RETURN QUERY
 SELECT q.id,q.machine_listing_id,q.owner_user_id,q.driver_user_id,q.site_name,q.site_location,q.starts_at,q.ends_at,q.status,q.decision_note,q.created_at,l.title,
        COALESCE(ow.display_name,'मशीन मालिक'),
        COALESCE(wp.full_name,du.display_name,'Driver')
 FROM public.machine_driver_assignment_requests q
 JOIN public.marketplace_listings l ON l.id=q.machine_listing_id
 JOIN public.app_users ow ON ow.id=q.owner_user_id
 JOIN public.app_users du ON du.id=q.driver_user_id
 LEFT JOIN public.worker_profiles wp ON wp.user_id=du.id
 WHERE q.owner_user_id=v_actor OR q.driver_user_id=v_actor
 ORDER BY q.created_at DESC LIMIT 100;
END $$;
REVOKE ALL ON FUNCTION public.app_list_machine_driver_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_list_machine_driver_requests() TO siteseva_app;
