-- SITE SEVA Preview: supervisor review states for driver daily entries.
ALTER TABLE public.driver_activity_entries
  DROP CONSTRAINT IF EXISTS driver_activity_entries_approval_status_check;
ALTER TABLE public.driver_activity_entries
  ADD CONSTRAINT driver_activity_entries_approval_status_check
  CHECK (approval_status IN ('PENDING','APPROVED','REJECTED','CORRECTION_REQUESTED'));
