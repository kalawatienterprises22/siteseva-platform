ALTER TABLE public.driver_activity_entries ADD COLUMN IF NOT EXISTS client_submission_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS driver_activity_entries_submission_id_uidx ON public.driver_activity_entries(driver_user_id,client_submission_id) WHERE client_submission_id IS NOT NULL;
