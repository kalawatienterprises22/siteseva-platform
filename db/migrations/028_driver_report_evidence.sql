CREATE TABLE IF NOT EXISTS public.driver_report_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
 entry_id uuid REFERENCES public.driver_activity_entries(id) ON DELETE SET NULL,
 driver_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 work_date date NOT NULL,
 object_key text NOT NULL UNIQUE,
 mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
 size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_report_evidence_assignment_date_idx ON public.driver_report_evidence(assignment_id,work_date);
CREATE INDEX IF NOT EXISTS driver_report_evidence_entry_idx ON public.driver_report_evidence(entry_id) WHERE entry_id IS NOT NULL;
ALTER TABLE public.driver_report_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_report_evidence FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_report_evidence FROM PUBLIC;
REVOKE ALL ON public.driver_report_evidence FROM siteseva_app;
GRANT SELECT,INSERT ON public.driver_report_evidence TO siteseva_app;
GRANT UPDATE(entry_id) ON public.driver_report_evidence TO siteseva_app;
DROP POLICY IF EXISTS driver_report_evidence_read ON public.driver_report_evidence;
CREATE POLICY driver_report_evidence_read ON public.driver_report_evidence FOR SELECT TO siteseva_app USING (
 driver_user_id = NULLIF(current_setting('app.user_id',true),'')::uuid
 OR EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=assignment_id AND (
  a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.supervisor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR a.contractor_organization_id IN (SELECT m.organization_id FROM public.app_org_memberships m WHERE m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE')
 ))
 OR current_setting('app.is_super_admin',true)='true'
);
DROP POLICY IF EXISTS driver_report_evidence_insert ON public.driver_report_evidence;
CREATE POLICY driver_report_evidence_insert ON public.driver_report_evidence FOR INSERT TO siteseva_app WITH CHECK (
 driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND entry_id IS NULL
 AND EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=assignment_id AND a.driver_user_id=driver_user_id AND a.status='ACTIVE')
);
DROP POLICY IF EXISTS driver_report_evidence_attach ON public.driver_report_evidence;
CREATE POLICY driver_report_evidence_attach ON public.driver_report_evidence FOR UPDATE TO siteseva_app
 USING (driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND entry_id IS NULL)
 WITH CHECK (driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND EXISTS (
  SELECT 1 FROM public.driver_activity_entries e
  WHERE e.id=entry_id AND e.assignment_id=assignment_id AND e.driver_user_id=driver_user_id
 ));
