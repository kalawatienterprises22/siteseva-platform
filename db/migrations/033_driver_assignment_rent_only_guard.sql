-- Enforce rental-only eligibility inside the SECURITY DEFINER driver assignment functions.
-- API filtering is not sufficient because callers may invoke the database functions directly.

CREATE OR REPLACE FUNCTION public.app_create_machine_driver_request(p_listing_id uuid, p_driver_user_id uuid, p_site_name text, p_site_location text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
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
  SELECT owner_user_id INTO v_owner FROM public.marketplace_listings
   WHERE id=p_listing_id AND owner_user_id=v_actor AND listing_type='RENT'
     AND status='APPROVED' AND availability_status='AVAILABLE' FOR UPDATE;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'MACHINE_NOT_OWNED_OR_APPROVED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_users u JOIN public.app_user_roles ur ON ur.user_id=u.id JOIN public.app_roles r ON r.id=ur.role_id WHERE u.id=p_driver_user_id AND u.status='ACTIVE' AND r.role_key='DRIVER') THEN
    RAISE EXCEPTION 'DRIVER_NOT_ACTIVE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.machine_listing_id=p_listing_id AND a.status IN ('ACTIVE','PLANNED')) THEN RAISE EXCEPTION 'MACHINE_ALREADY_ASSIGNED'; END IF;
  INSERT INTO public.machine_driver_assignment_requests(machine_listing_id,owner_user_id,driver_user_id,site_name,site_location,starts_at,ends_at)
  VALUES(p_listing_id,v_actor,p_driver_user_id,trim(p_site_name),trim(p_site_location),COALESCE(p_starts_at,now()),p_ends_at)
  RETURNING id INTO v_request;
  RETURN v_request;
END $function$;

CREATE OR REPLACE FUNCTION public.app_decide_machine_driver_request(p_request_id uuid, p_decision text, p_note text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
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
    SELECT owner_user_id INTO v_listing_owner FROM public.marketplace_listings
     WHERE id=v_req.machine_listing_id AND owner_user_id=v_req.owner_user_id
       AND listing_type='RENT' AND status='APPROVED'
       AND availability_status='AVAILABLE' FOR UPDATE;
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
END $function$;
