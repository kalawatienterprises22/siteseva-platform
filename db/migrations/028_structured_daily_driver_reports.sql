-- Add a single structured daily report while preserving the existing revision and approval trail.
ALTER TABLE public.driver_activity_entries DROP CONSTRAINT IF EXISTS driver_activity_entries_entry_type_check;
ALTER TABLE public.driver_activity_entries ADD CONSTRAINT driver_activity_entries_entry_type_check
 CHECK (entry_type IN ('WORK_START','WORK_STOP','DIESEL','HOUR_METER','TRIP','BREAKDOWN','REPAIR','DAILY_REPORT'));
CREATE INDEX IF NOT EXISTS driver_daily_report_lookup_idx
 ON public.driver_activity_entries(assignment_id,entry_at DESC)
 WHERE entry_type='DAILY_REPORT';
