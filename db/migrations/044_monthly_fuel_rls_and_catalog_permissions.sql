-- Restrict monthly diesel opening-stock rows to their machine owner.
ALTER TABLE public.machine_assignment_monthly_fuel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_assignment_monthly_fuel FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.machine_assignment_monthly_fuel FROM PUBLIC, siteseva_app;
GRANT SELECT, INSERT ON public.machine_assignment_monthly_fuel TO siteseva_app;
GRANT UPDATE (opening_stock_litres, benchmark_lph, updated_at)
 ON public.machine_assignment_monthly_fuel TO siteseva_app;

DROP POLICY IF EXISTS monthly_fuel_owner_read ON public.machine_assignment_monthly_fuel;
CREATE POLICY monthly_fuel_owner_read ON public.machine_assignment_monthly_fuel
 FOR SELECT TO siteseva_app USING (
  current_setting('app.is_super_admin',true)='true'
  OR EXISTS (SELECT 1 FROM public.machine_assignments a
   WHERE a.id=machine_assignment_monthly_fuel.assignment_id
    AND a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 );
DROP POLICY IF EXISTS monthly_fuel_owner_insert ON public.machine_assignment_monthly_fuel;
CREATE POLICY monthly_fuel_owner_insert ON public.machine_assignment_monthly_fuel
 FOR INSERT TO siteseva_app WITH CHECK (
  created_by=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM public.machine_assignments a
   WHERE a.id=machine_assignment_monthly_fuel.assignment_id
    AND a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 );
DROP POLICY IF EXISTS monthly_fuel_owner_update ON public.machine_assignment_monthly_fuel;
CREATE POLICY monthly_fuel_owner_update ON public.machine_assignment_monthly_fuel
 FOR UPDATE TO siteseva_app USING (
  EXISTS (SELECT 1 FROM public.machine_assignments a
   WHERE a.id=machine_assignment_monthly_fuel.assignment_id
    AND a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 ) WITH CHECK (
  created_by=NULLIF(current_setting('app.user_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM public.machine_assignments a
   WHERE a.id=machine_assignment_monthly_fuel.assignment_id
    AND a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
 );

-- Role and lookup catalogues are read-only to the application runtime.
REVOKE ALL ON public.app_roles, public.app_permissions, public.app_role_permissions,
 public.marketplace_categories, public.marketplace_service_types, public.marketplace_states,
 public.marketplace_subcategories, public.membership_plans FROM PUBLIC, siteseva_app;
GRANT SELECT ON public.app_roles, public.app_permissions, public.app_role_permissions,
 public.marketplace_categories, public.marketplace_service_types, public.marketplace_states,
 public.marketplace_subcategories, public.membership_plans TO siteseva_app;
