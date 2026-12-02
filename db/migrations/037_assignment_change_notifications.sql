-- Assignment-level notifications may not refer to a driver entry revision.
ALTER TABLE public.activity_notifications ALTER COLUMN entry_id DROP NOT NULL;
ALTER TABLE public.activity_notifications ALTER COLUMN revision_no DROP NOT NULL;