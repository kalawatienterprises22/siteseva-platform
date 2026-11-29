-- Contractor-owned Project/Site foundation for Preview launch.
CREATE TABLE IF NOT EXISTS contractor_projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES app_organizations(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
 project_name text NOT NULL CHECK (char_length(project_name) BETWEEN 3 AND 160),
 site_location text NOT NULL CHECK (char_length(site_location) BETWEEN 2 AND 240),
 notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
 status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','COMPLETED','ARCHIVED')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contractor_projects_org_status_idx ON contractor_projects(organization_id,status,created_at DESC);
ALTER TABLE contractor_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE contractor_projects FORCE ROW LEVEL SECURITY;
REVOKE ALL ON contractor_projects FROM PUBLIC;
REVOKE ALL ON contractor_projects FROM siteseva_app;
ALTER TABLE machine_assignments ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES contractor_projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS machine_assignments_project_idx ON machine_assignments(project_id);
CREATE OR REPLACE FUNCTION app_list_contractor_projects()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $function$
DECLARE v_actor uuid; v_result jsonb;
BEGIN
 v_actor := nullif(current_setting('app.user_id',true),'')::uuid;
 IF v_actor IS NULL OR NOT EXISTS(SELECT 1 FROM app_users WHERE id=v_actor AND status='ACTIVE') THEN RAISE EXCEPTION 'actor not allowed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR' JOIN app_org_memberships m ON m.user_id=ur.user_id AND m.organization_id=ur.organization_id AND m.membership_status='ACTIVE' WHERE ur.user_id=v_actor) THEN RAISE EXCEPTION 'role not allowed'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',p.id,'organization_id',p.organization_id,'project_name',p.project_name,'site_location',p.site_location,'notes',p.notes,'status',p.status,'created_at',p.created_at,'updated_at',p.updated_at) ORDER BY p.created_at DESC),'[]'::jsonb)
 INTO v_result FROM contractor_projects p WHERE EXISTS(SELECT 1 FROM app_org_memberships m JOIN app_user_roles ur ON ur.user_id=m.user_id AND ur.organization_id=m.organization_id JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR' WHERE m.user_id=v_actor AND m.organization_id=p.organization_id AND m.membership_status='ACTIVE');
 RETURN v_result;
END; $function$;
CREATE OR REPLACE FUNCTION app_create_contractor_project(p_organization_id uuid,p_project_name text,p_site_location text,p_notes text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $function$
DECLARE v_actor uuid; v_project contractor_projects%ROWTYPE;
BEGIN
 v_actor := nullif(current_setting('app.user_id',true),'')::uuid;
 IF v_actor IS NULL OR NOT EXISTS(SELECT 1 FROM app_users WHERE id=v_actor AND status='ACTIVE') THEN RAISE EXCEPTION 'actor not allowed'; END IF;
 IF p_project_name IS NULL OR char_length(btrim(p_project_name)) NOT BETWEEN 3 AND 160 OR p_site_location IS NULL OR char_length(btrim(p_site_location)) NOT BETWEEN 2 AND 240 OR char_length(COALESCE(p_notes,'')) > 2000 THEN RAISE EXCEPTION 'invalid project data'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR' JOIN app_org_memberships m ON m.user_id=ur.user_id AND m.organization_id=ur.organization_id AND m.membership_status='ACTIVE' JOIN app_organizations o ON o.id=m.organization_id AND o.status='ACTIVE' WHERE ur.user_id=v_actor AND ur.organization_id=p_organization_id) THEN RAISE EXCEPTION 'organization not allowed'; END IF;
 INSERT INTO contractor_projects(organization_id,created_by,project_name,site_location,notes) VALUES(p_organization_id,v_actor,btrim(p_project_name),btrim(p_site_location),COALESCE(p_notes,'')) RETURNING * INTO v_project;
 RETURN jsonb_build_object('id',v_project.id,'organization_id',v_project.organization_id,'project_name',v_project.project_name,'site_location',v_project.site_location,'notes',v_project.notes,'status',v_project.status,'created_at',v_project.created_at);
END; $function$;
REVOKE ALL ON FUNCTION app_list_contractor_projects() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_create_contractor_project(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_list_contractor_projects() TO siteseva_app;
GRANT EXECUTE ON FUNCTION app_create_contractor_project(uuid,text,text,text) TO siteseva_app;
