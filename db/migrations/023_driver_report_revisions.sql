-- SITE SEVA Preview: append-only revisions for driver daily reports.
CREATE TABLE IF NOT EXISTS public.driver_activity_entry_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.driver_activity_entries(id) ON DELETE RESTRICT,
  revision_no integer NOT NULL CHECK (revision_no > 0),
  entry_type text NOT NULL CHECK (entry_type IN ('WORK_START','WORK_STOP','DIESEL','HOUR_METER','TRIP','BREAKDOWN','REPAIR')),
  entry_at timestamptz NOT NULL,
  numeric_value numeric,
  notes text NOT NULL DEFAULT '',
  submitted_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CORRECTION_REQUESTED')),
  reviewed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT driver_activity_entry_revisions_entry_revision_unique UNIQUE(entry_id, revision_no)
);
CREATE INDEX IF NOT EXISTS driver_activity_entry_revisions_latest_idx
  ON public.driver_activity_entry_revisions(entry_id, revision_no DESC);
ALTER TABLE public.driver_activity_entry_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_activity_entry_revisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_activity_entry_revisions FROM PUBLIC;
GRANT SELECT, INSERT ON public.driver_activity_entry_revisions TO siteseva_app;
GRANT UPDATE(status, reviewed_by, reviewed_at, review_note) ON public.driver_activity_entry_revisions TO siteseva_app;
DROP POLICY IF EXISTS driver_entry_revision_read_scope ON public.driver_activity_entry_revisions;
CREATE POLICY driver_entry_revision_read_scope ON public.driver_activity_entry_revisions
FOR SELECT USING (
  submitted_by = NULLIF(current_setting('app.user_id', true), '')::uuid
  OR EXISTS (
    SELECT 1 FROM public.driver_activity_entries e
    JOIN public.machine_assignments a ON a.id=e.assignment_id
    WHERE e.id=driver_activity_entry_revisions.entry_id
      AND (a.owner_user_id=NULLIF(current_setting('app.user_id', true), '')::uuid
        OR a.supervisor_user_id=NULLIF(current_setting('app.user_id', true), '')::uuid
        OR EXISTS (
          SELECT 1 FROM public.app_org_memberships m
          WHERE m.organization_id=a.contractor_organization_id
            AND m.user_id=NULLIF(current_setting('app.user_id', true), '')::uuid
            AND m.membership_status='ACTIVE'
        ))
  )
  OR current_setting('app.is_super_admin', true)='true'
);
DROP POLICY IF EXISTS driver_entry_revision_submit ON public.driver_activity_entry_revisions;
CREATE POLICY driver_entry_revision_submit ON public.driver_activity_entry_revisions
FOR INSERT WITH CHECK (
  submitted_by=NULLIF(current_setting('app.user_id', true), '')::uuid
  AND status='PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.driver_activity_entries e
    JOIN public.machine_assignments a ON a.id=e.assignment_id
    WHERE e.id=driver_activity_entry_revisions.entry_id
      AND e.driver_user_id=submitted_by
      AND a.driver_user_id=submitted_by AND a.status='ACTIVE'
  )
);
DROP POLICY IF EXISTS driver_entry_revision_review ON public.driver_activity_entry_revisions;
CREATE POLICY driver_entry_revision_review ON public.driver_activity_entry_revisions
FOR UPDATE USING (
  status='PENDING' AND EXISTS (
    SELECT 1 FROM public.driver_activity_entries e
    JOIN public.machine_assignments a ON a.id=e.assignment_id
    WHERE e.id=driver_activity_entry_revisions.entry_id
      AND a.supervisor_user_id=NULLIF(current_setting('app.user_id', true), '')::uuid
      AND a.status='ACTIVE'
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.driver_activity_entries e
    JOIN public.machine_assignments a ON a.id=e.assignment_id
    WHERE e.id=driver_activity_entry_revisions.entry_id
      AND a.supervisor_user_id=NULLIF(current_setting('app.user_id', true), '')::uuid
      AND a.status='ACTIVE'
  )
);
-- Allow only the assigned driver to resubmit a correction-requested report.
CREATE POLICY driver_entry_correction_resubmit ON public.driver_activity_entries
FOR UPDATE
USING (
  driver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND approval_status='CORRECTION_REQUESTED'
  AND EXISTS (
    SELECT 1 FROM public.machine_assignments a
    WHERE a.id=driver_activity_entries.assignment_id
      AND a.driver_user_id=driver_activity_entries.driver_user_id
      AND a.status='ACTIVE'
  )
)
WITH CHECK (
  driver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND approval_status='PENDING'
  AND EXISTS (
    SELECT 1 FROM public.machine_assignments a
    WHERE a.id=driver_activity_entries.assignment_id
      AND a.driver_user_id=driver_activity_entries.driver_user_id
      AND a.status='ACTIVE'
  )
);

-- Preserve a first immutable snapshot for every report already in the database.
INSERT INTO public.driver_activity_entry_revisions
  (entry_id, revision_no, entry_type, entry_at, numeric_value, notes, submitted_by, status, reviewed_by, reviewed_at, review_note, created_at)
SELECT e.id, 1, e.entry_type, e.entry_at, e.numeric_value, COALESCE(e.notes,''), e.driver_user_id,
       e.approval_status, e.reviewed_by, e.reviewed_at, e.review_note, e.created_at
FROM public.driver_activity_entries e
WHERE NOT EXISTS (
  SELECT 1 FROM public.driver_activity_entry_revisions r WHERE r.entry_id=e.id
);
