-- SITE SEVA Preview: allow drivers to resubmit rejected reports while preserving revision history.
DROP POLICY IF EXISTS driver_entry_correction_resubmit ON public.driver_activity_entries;
CREATE POLICY driver_entry_correction_resubmit ON public.driver_activity_entries
FOR UPDATE TO siteseva_app
USING (
  driver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND approval_status IN ('CORRECTION_REQUESTED','REJECTED')
  AND EXISTS (
    SELECT 1 FROM public.machine_assignments a
    WHERE a.id = driver_activity_entries.assignment_id
      AND a.driver_user_id = driver_activity_entries.driver_user_id
      AND a.status = 'ACTIVE'
  )
)
WITH CHECK (
  driver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND approval_status = 'PENDING'
  AND EXISTS (
    SELECT 1 FROM public.machine_assignments a
    WHERE a.id = driver_activity_entries.assignment_id
      AND a.driver_user_id = driver_activity_entries.driver_user_id
      AND a.status = 'ACTIVE'
  )
);
