-- Contractor-controlled, supervisor-accepted assignment workflow.
-- The request table is not directly granted to the runtime role; all writes
-- pass through the validated SECURITY DEFINER function below.
CREATE TABLE IF NOT EXISTS machine_supervisor_assignment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES machine_assignments(id) ON DELETE RESTRICT,
  contractor_organization_id uuid NOT NULL REFERENCES app_organizations(id) ON DELETE RESTRICT,
  supervisor_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_supervisor_requests_contractor ON machine_supervisor_assignment_requests(contractor_organization_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supervisor_requests_supervisor ON machine_supervisor_assignment_requests(supervisor_user_id,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_supervisor_request_pending ON machine_supervisor_assignment_requests(assignment_id) WHERE status='PENDING';
REVOKE ALL ON machine_supervisor_assignment_requests FROM PUBLIC, siteseva_app;

CREATE OR REPLACE FUNCTION app_manage_supervisor_assignment(
  p_action text,
  p_target_id uuid,
  p_supervisor_user_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS TABLE(request_id uuid, request_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_actor uuid;
  v_assignment machine_assignments%ROWTYPE;
  v_request machine_supervisor_assignment_requests%ROWTYPE;
  v_org uuid;
BEGIN
  v_actor := nullif(current_setting('app.user_id', true), '')::uuid;
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'actor not allowed';
  END IF;

  IF p_action = 'REQUEST' THEN
    SELECT * INTO v_assignment
      FROM machine_assignments
     WHERE id = p_target_id
     FOR UPDATE;
    IF NOT FOUND OR v_assignment.contractor_organization_id IS NULL
       OR v_assignment.status NOT IN ('ACTIVE','PLANNED') THEN
      RAISE EXCEPTION 'assignment not found';
    END IF;
    v_org := v_assignment.contractor_organization_id;

    IF NOT EXISTS (
      SELECT 1 FROM app_org_memberships m
      JOIN app_user_roles ur ON ur.user_id=m.user_id AND ur.organization_id=m.organization_id
      JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR'
      WHERE m.organization_id=v_org AND m.user_id=v_actor AND m.membership_status='ACTIVE'
    ) THEN
      RAISE EXCEPTION 'contractor not allowed';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM app_users u
      JOIN app_org_memberships m ON m.user_id=u.id AND m.organization_id=v_org AND m.membership_status='ACTIVE'
      JOIN app_user_roles ur ON ur.user_id=u.id AND ur.organization_id=v_org
      JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR'
      WHERE u.id=p_supervisor_user_id AND u.status='ACTIVE'
    ) THEN
      RAISE EXCEPTION 'supervisor not active or not assigned';
    END IF;

    IF v_assignment.supervisor_user_id IS NOT NULL
       AND v_assignment.supervisor_user_id <> p_supervisor_user_id THEN
      RAISE EXCEPTION 'assignment already has supervisor';
    END IF;

    INSERT INTO machine_supervisor_assignment_requests
      (assignment_id,contractor_organization_id,supervisor_user_id,requested_by)
    VALUES (v_assignment.id,v_org,p_supervisor_user_id,v_actor)
    RETURNING id,status INTO request_id,request_status;

    INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
    VALUES(v_actor,'CONTRACTOR','SUPERVISOR_ASSIGNMENT_REQUESTED','MACHINE_ASSIGNMENT',v_assignment.id::text,'SUCCESS',
      jsonb_build_object('request_id',request_id,'supervisor_user_id',p_supervisor_user_id,'organization_id',v_org));
    RETURN NEXT;
    RETURN;
  END IF;

  IF p_action IN ('ACCEPT','REJECT') THEN
    SELECT * INTO v_request
      FROM machine_supervisor_assignment_requests
     WHERE id=p_target_id
     FOR UPDATE;
    IF NOT FOUND OR v_request.status <> 'PENDING' THEN
      RAISE EXCEPTION 'request not found or not pending';
    END IF;
    IF v_request.supervisor_user_id <> v_actor THEN
      RAISE EXCEPTION 'supervisor not assigned';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM app_users u
      JOIN app_org_memberships m ON m.user_id=u.id AND m.organization_id=v_request.contractor_organization_id AND m.membership_status='ACTIVE'
      JOIN app_user_roles ur ON ur.user_id=u.id AND ur.organization_id=m.organization_id
      JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR'
      WHERE u.id=v_actor AND u.status='ACTIVE'
    ) THEN
      RAISE EXCEPTION 'supervisor not active';
    END IF;

    IF p_action='ACCEPT' THEN
      UPDATE machine_assignments
         SET supervisor_user_id=v_actor,updated_at=now()
       WHERE id=v_request.assignment_id
         AND status IN ('ACTIVE','PLANNED')
         AND (supervisor_user_id IS NULL OR supervisor_user_id=v_actor);
      IF NOT FOUND THEN
        RAISE EXCEPTION 'assignment already has supervisor or is inactive';
      END IF;
      UPDATE machine_supervisor_assignment_requests
         SET status='ACCEPTED',responded_at=now(),decision_note=NULL
       WHERE id=v_request.id;
      request_status := 'ACCEPTED';
    ELSE
      UPDATE machine_supervisor_assignment_requests
         SET status='REJECTED',responded_at=now(),decision_note=left(coalesce(p_note,''),500)
       WHERE id=v_request.id;
      request_status := 'REJECTED';
    END IF;

    request_id := v_request.id;
    INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
    VALUES(v_actor,'SITE_SUPERVISOR',CASE WHEN p_action='ACCEPT' THEN 'SUPERVISOR_ASSIGNMENT_ACCEPTED' ELSE 'SUPERVISOR_ASSIGNMENT_REJECTED' END,
      'MACHINE_ASSIGNMENT',v_request.assignment_id::text,'SUCCESS',
      jsonb_build_object('request_id',v_request.id,'note',CASE WHEN p_action='REJECT' THEN left(coalesce(p_note,''),500) ELSE NULL END));
    RETURN NEXT;
    RETURN;
  END IF;

  RAISE EXCEPTION 'invalid action';
END;
$function$;

REVOKE ALL ON FUNCTION app_manage_supervisor_assignment(text,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_manage_supervisor_assignment(text,uuid,uuid,text) TO siteseva_app;
