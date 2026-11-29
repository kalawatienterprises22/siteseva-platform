-- Read-only dashboard projection for the supervisor assignment workflow.
-- Direct table access remains revoked; this function enforces the caller's role and organization.
CREATE OR REPLACE FUNCTION app_list_supervisor_assignments()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_actor uuid;
  v_is_contractor boolean;
  v_is_supervisor boolean;
  v_result jsonb;
BEGIN
  v_actor := nullif(current_setting('app.user_id', true), '')::uuid;
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM app_users u WHERE u.id=v_actor AND u.status='ACTIVE'
  ) THEN
    RAISE EXCEPTION 'actor not allowed';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM app_user_roles ur
    JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR'
    JOIN app_org_memberships m ON m.user_id=ur.user_id
      AND m.organization_id=ur.organization_id AND m.membership_status='ACTIVE'
    WHERE ur.user_id=v_actor
  ) INTO v_is_contractor;

  SELECT EXISTS (
    SELECT 1 FROM app_user_roles ur
    JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR'
    JOIN app_org_memberships m ON m.user_id=ur.user_id
      AND m.organization_id=ur.organization_id AND m.membership_status='ACTIVE'
    WHERE ur.user_id=v_actor
  ) INTO v_is_supervisor;

  IF NOT v_is_contractor AND NOT v_is_supervisor THEN
    RAISE EXCEPTION 'role not allowed';
  END IF;

  SELECT jsonb_build_object(
    'assignments', CASE WHEN v_is_contractor THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'organization_id',a.contractor_organization_id,
        'site_name',a.site_name,'site_location',a.site_location,
        'status',a.status,'machine_title',l.title,
        'supervisor_user_id',a.supervisor_user_id,
        'supervisor_name',su.display_name
      ) ORDER BY a.starts_at DESC)
      FROM machine_assignments a
      JOIN marketplace_listings l ON l.id=a.machine_listing_id
      JOIN app_org_memberships m ON m.organization_id=a.contractor_organization_id
        AND m.user_id=v_actor AND m.membership_status='ACTIVE'
      AND a.contractor_organization_id IN (
        SELECT ur.organization_id FROM app_user_roles ur
        JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR'
        JOIN app_org_memberships cm ON cm.user_id=ur.user_id AND cm.organization_id=ur.organization_id AND cm.membership_status='ACTIVE'
        WHERE ur.user_id=v_actor
      )
      LEFT JOIN app_users su ON su.id=a.supervisor_user_id
      WHERE a.status IN ('ACTIVE','PLANNED')
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'supervisors', CASE WHEN v_is_contractor THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',u.id,'organization_id',m.organization_id,'name',u.display_name
      ) ORDER BY u.display_name)
      FROM app_org_memberships m
      JOIN app_users u ON u.id=m.user_id AND u.status='ACTIVE'
      JOIN app_user_roles ur ON ur.user_id=u.id AND ur.organization_id=m.organization_id
      JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR'
      WHERE m.membership_status='ACTIVE'
        AND m.organization_id IN (
          SELECT cm.organization_id FROM app_org_memberships cm
          JOIN app_user_roles cur ON cur.user_id=cm.user_id AND cur.organization_id=cm.organization_id
          JOIN app_roles cr ON cr.id=cur.role_id AND cr.role_key='CONTRACTOR'
          WHERE cm.user_id=v_actor AND cm.membership_status='ACTIVE'
        )
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'requests', CASE
      WHEN v_is_supervisor AND NOT v_is_contractor THEN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id',q.id,'assignment_id',q.assignment_id,'status',q.status,
          'created_at',q.created_at,'decision_note',q.decision_note,
          'machine_title',l.title,'site_name',a.site_name,
          'site_location',a.site_location,'contractor_name',o.name
        ) ORDER BY q.created_at DESC)
        FROM machine_supervisor_assignment_requests q
        JOIN machine_assignments a ON a.id=q.assignment_id
        JOIN marketplace_listings l ON l.id=a.machine_listing_id
        JOIN app_organizations o ON o.id=q.contractor_organization_id
        WHERE q.supervisor_user_id=v_actor AND q.status='PENDING'
      ), '[]'::jsonb)
      WHEN v_is_contractor THEN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id',q.id,'assignment_id',q.assignment_id,'status',q.status,
          'created_at',q.created_at,'decision_note',q.decision_note,
          'machine_title',l.title,'site_name',a.site_name,
          'site_location',a.site_location,'supervisor_user_id',q.supervisor_user_id,
          'supervisor_name',u.display_name
        ) ORDER BY q.created_at DESC)
        FROM machine_supervisor_assignment_requests q
        JOIN machine_assignments a ON a.id=q.assignment_id
        JOIN marketplace_listings l ON l.id=a.machine_listing_id
        JOIN app_org_memberships m ON m.organization_id=q.contractor_organization_id
          AND m.user_id=v_actor AND m.membership_status='ACTIVE'
        AND q.contractor_organization_id IN (
          SELECT ur.organization_id FROM app_user_roles ur
          JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR'
          JOIN app_org_memberships cm ON cm.user_id=ur.user_id AND cm.organization_id=ur.organization_id AND cm.membership_status='ACTIVE'
          WHERE ur.user_id=v_actor
        )
        LEFT JOIN app_users u ON u.id=q.supervisor_user_id
        WHERE q.created_at > now() - interval '90 days'
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION app_list_supervisor_assignments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_list_supervisor_assignments() TO siteseva_app;
