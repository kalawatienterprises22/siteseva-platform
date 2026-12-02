-- Correct driver evidence row ownership checks. The previous predicates contained tautological self-comparisons.
DROP POLICY IF EXISTS driver_report_evidence_insert ON public.driver_report_evidence;
CREATE POLICY driver_report_evidence_insert ON public.driver_report_evidence
 FOR INSERT TO siteseva_app
 WITH CHECK (
  driver_user_id = nullif(current_setting('app.user_id',true),'')::uuid
  AND entry_id IS NULL
  AND EXISTS (
   SELECT 1 FROM public.machine_assignments a
   WHERE a.id = driver_report_evidence.assignment_id
     AND a.driver_user_id = driver_report_evidence.driver_user_id
     AND a.status = 'ACTIVE'
  )
);

DROP POLICY IF EXISTS driver_report_evidence_attach ON public.driver_report_evidence;
CREATE POLICY driver_report_evidence_attach ON public.driver_report_evidence
 FOR UPDATE TO siteseva_app
 USING (
  driver_user_id = nullif(current_setting('app.user_id',true),'')::uuid
  AND entry_id IS NULL
 )
 WITH CHECK (
  driver_user_id = nullif(current_setting('app.user_id',true),'')::uuid
  AND entry_id IS NOT NULL
  AND EXISTS (
   SELECT 1 FROM public.driver_activity_entries e
   WHERE e.id = driver_report_evidence.entry_id
     AND e.assignment_id = driver_report_evidence.assignment_id
     AND e.driver_user_id = driver_report_evidence.driver_user_id
  )
);
