-- Immutable audit trail for assignment-level edits and change verification.
CREATE TABLE IF NOT EXISTS public.machine_assignment_change_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
  entry_id uuid NULL REFERENCES public.driver_activity_entries(id) ON DELETE SET NULL,
  field_label text NOT NULL CHECK (length(trim(field_label)) BETWEEN 2 AND 120),
  old_value jsonb,
  new_value jsonb NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  changed_by uuid NOT NULL REFERENCES public.app_users(id),
  changed_by_role text NOT NULL CHECK (changed_by_role IN ('MACHINE_OWNER','DRIVER','CONTRACTOR','SITE_SUPERVISOR','SUPER_ADMIN')),
  supervisor_user_id uuid NULL REFERENCES public.app_users(id),
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  reviewed_by uuid NULL REFERENCES public.app_users(id),
  review_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS machine_assignment_change_audits_assignment_created_idx
  ON public.machine_assignment_change_audits (assignment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS machine_assignment_change_audits_supervisor_status_idx
  ON public.machine_assignment_change_audits (supervisor_user_id, verification_status, created_at DESC);
