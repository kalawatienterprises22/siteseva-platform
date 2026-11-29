-- Consent-based live location: latest point only, no historical route trail.
CREATE TABLE IF NOT EXISTS public.machine_location_consents (
 assignment_id uuid PRIMARY KEY REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
 driver_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 consent_version text NOT NULL,
 enabled_at timestamptz,
 disabled_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.machine_live_locations (
 assignment_id uuid PRIMARY KEY REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
 driver_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
 longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
 accuracy_m double precision NOT NULL CHECK (accuracy_m >= 0 AND accuracy_m <= 10000),
 captured_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS machine_live_locations_expiry_idx ON public.machine_live_locations(expires_at);
ALTER TABLE public.machine_location_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_location_consents FORCE ROW LEVEL SECURITY;
ALTER TABLE public.machine_live_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_live_locations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.machine_location_consents FROM PUBLIC;
REVOKE ALL ON public.machine_location_consents FROM siteseva_app;
GRANT SELECT,INSERT,UPDATE ON public.machine_location_consents TO siteseva_app;
REVOKE ALL ON public.machine_live_locations FROM PUBLIC;
REVOKE ALL ON public.machine_live_locations FROM siteseva_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.machine_live_locations TO siteseva_app;
DROP POLICY IF EXISTS machine_location_consents_read ON public.machine_location_consents;
CREATE POLICY machine_location_consents_read ON public.machine_location_consents FOR SELECT TO siteseva_app USING (
 machine_location_consents.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 OR EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=machine_location_consents.assignment_id AND (
  a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.supervisor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.contractor_organization_id IN (SELECT m.organization_id FROM public.app_org_memberships m WHERE m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE')
 ))
 OR current_setting('app.is_super_admin',true)='true'
);
DROP POLICY IF EXISTS machine_location_consents_driver_insert ON public.machine_location_consents;
CREATE POLICY machine_location_consents_driver_insert ON public.machine_location_consents FOR INSERT TO siteseva_app WITH CHECK (
 machine_location_consents.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND (machine_location_consents.enabled=false OR EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=machine_location_consents.assignment_id AND a.driver_user_id=machine_location_consents.driver_user_id AND a.status='ACTIVE'))
);
DROP POLICY IF EXISTS machine_location_consents_driver_update ON public.machine_location_consents;
CREATE POLICY machine_location_consents_driver_update ON public.machine_location_consents FOR UPDATE TO siteseva_app
 USING (machine_location_consents.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 WITH CHECK (machine_location_consents.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND (machine_location_consents.enabled=false OR EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=machine_location_consents.assignment_id AND a.driver_user_id=machine_location_consents.driver_user_id AND a.status='ACTIVE')));
DROP POLICY IF EXISTS machine_live_locations_read ON public.machine_live_locations;
CREATE POLICY machine_live_locations_read ON public.machine_live_locations FOR SELECT TO siteseva_app USING (
 machine_live_locations.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 OR EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=machine_live_locations.assignment_id AND (
  a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.supervisor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.contractor_organization_id IN (SELECT m.organization_id FROM public.app_org_memberships m WHERE m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE')
 ))
 OR current_setting('app.is_super_admin',true)='true'
);
DROP POLICY IF EXISTS machine_live_locations_driver_write ON public.machine_live_locations;
CREATE POLICY machine_live_locations_driver_write ON public.machine_live_locations FOR INSERT TO siteseva_app WITH CHECK (
 machine_live_locations.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.machine_assignments a JOIN public.machine_location_consents c ON c.assignment_id=a.id
  WHERE a.id=machine_live_locations.assignment_id AND a.driver_user_id=machine_live_locations.driver_user_id AND a.status='ACTIVE' AND c.driver_user_id=machine_live_locations.driver_user_id AND c.enabled=true)
);
DROP POLICY IF EXISTS machine_live_locations_driver_update ON public.machine_live_locations;
CREATE POLICY machine_live_locations_driver_update ON public.machine_live_locations FOR UPDATE TO siteseva_app
 USING (machine_live_locations.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 WITH CHECK (
  machine_live_locations.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM public.machine_assignments a JOIN public.machine_location_consents c ON c.assignment_id=a.id
   WHERE a.id=machine_live_locations.assignment_id AND a.driver_user_id=machine_live_locations.driver_user_id AND a.status='ACTIVE' AND c.driver_user_id=machine_live_locations.driver_user_id AND c.enabled=true)
 );
DROP POLICY IF EXISTS machine_live_locations_driver_delete ON public.machine_live_locations;
CREATE POLICY machine_live_locations_driver_delete ON public.machine_live_locations FOR DELETE TO siteseva_app USING (machine_live_locations.driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);

-- Automatically revoke consent and erase the last point when an assignment ends.
CREATE OR REPLACE FUNCTION public.app_reset_machine_location_on_assignment_end()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
 IF OLD.status='ACTIVE' AND NEW.status<>'ACTIVE' THEN
  UPDATE public.machine_location_consents
   SET enabled=false,disabled_at=now(),updated_at=now()
   WHERE assignment_id=NEW.id AND enabled=true;
  DELETE FROM public.machine_live_locations WHERE assignment_id=NEW.id;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.app_reset_machine_location_on_assignment_end() FROM PUBLIC;
DROP TRIGGER IF EXISTS machine_location_revoke_on_assignment_end ON public.machine_assignments;
CREATE TRIGGER machine_location_revoke_on_assignment_end
AFTER UPDATE OF status ON public.machine_assignments
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.app_reset_machine_location_on_assignment_end();
