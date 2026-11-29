CREATE TABLE IF NOT EXISTS public.activity_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
 entry_id uuid NOT NULL REFERENCES public.driver_activity_entries(id) ON DELETE CASCADE,
 revision_no integer NOT NULL CHECK (revision_no > 0),
 recipient_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 actor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 notification_type text NOT NULL CHECK (notification_type IN ('SUPERVISOR_APPROVED','SUPERVISOR_REJECTED','SUPERVISOR_CORRECTION_REQUESTED')),
 title text NOT NULL,
 body text NOT NULL,
 status text NOT NULL DEFAULT 'UNREAD' CHECK (status IN ('UNREAD','READ','ARCHIVED')),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 CONSTRAINT activity_notifications_dedupe UNIQUE(entry_id,revision_no,recipient_user_id,notification_type)
);
CREATE INDEX IF NOT EXISTS activity_notifications_recipient_created_idx ON public.activity_notifications(recipient_user_id,created_at DESC);
ALTER TABLE public.activity_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_notifications FROM PUBLIC;
GRANT SELECT,INSERT ON public.activity_notifications TO siteseva_app;
GRANT UPDATE(status,read_at) ON public.activity_notifications TO siteseva_app;
DROP POLICY IF EXISTS activity_notifications_recipient_read ON public.activity_notifications;
CREATE POLICY activity_notifications_recipient_read ON public.activity_notifications
 FOR SELECT TO siteseva_app
 USING (recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);
DROP POLICY IF EXISTS activity_notifications_recipient_update ON public.activity_notifications;
CREATE POLICY activity_notifications_recipient_update ON public.activity_notifications
 FOR UPDATE TO siteseva_app
 USING (recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 WITH CHECK (recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);
DROP POLICY IF EXISTS activity_notifications_supervisor_insert ON public.activity_notifications;
CREATE POLICY activity_notifications_supervisor_insert ON public.activity_notifications
 FOR INSERT TO siteseva_app
 WITH CHECK (
  actor_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (
   SELECT 1 FROM public.machine_assignments a
   JOIN public.driver_activity_entries e ON e.assignment_id=a.id
   WHERE a.id=activity_notifications.assignment_id
    AND e.id=activity_notifications.entry_id
    AND a.supervisor_user_id=actor_user_id
    AND a.status='ACTIVE'
    AND e.driver_user_id=a.driver_user_id
    AND recipient_user_id IN (a.driver_user_id,a.owner_user_id)
  )
);
