-- SITE SEVA Fleet Operations: additive trip and expense records for Transport Providers.
-- Existing marketplace listings, machine assignments and driver work logs remain the source of truth for those workflows.
CREATE TABLE IF NOT EXISTS public.transport_fleet_trips (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 provider_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 vehicle_listing_id uuid NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE RESTRICT,
 driver_user_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
 customer_name text NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 160),
 origin text NOT NULL CHECK (char_length(btrim(origin)) BETWEEN 2 AND 240),
 destination text NOT NULL CHECK (char_length(btrim(destination)) BETWEEN 2 AND 240),
 status text NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','IN_PROGRESS','COMPLETED','CANCELLED')),
 start_meter numeric(14,2) CHECK (start_meter IS NULL OR start_meter >= 0),
 end_meter numeric(14,2) CHECK (end_meter IS NULL OR end_meter >= 0),
 started_at timestamptz,
 completed_at timestamptz,
 notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (end_meter IS NULL OR start_meter IS NULL OR end_meter >= start_meter),
 CHECK ((status <> 'COMPLETED') OR completed_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS transport_fleet_trips_provider_idx ON public.transport_fleet_trips(provider_user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS transport_fleet_trips_vehicle_idx ON public.transport_fleet_trips(vehicle_listing_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.transport_fleet_expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 trip_id uuid NOT NULL REFERENCES public.transport_fleet_trips(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 expense_type text NOT NULL CHECK (expense_type IN ('FUEL','TOLL','MAINTENANCE','DRIVER_WAGE','OTHER')),
 amount numeric(14,2) NOT NULL CHECK (amount > 0),
 litres numeric(12,2) CHECK (litres IS NULL OR litres >= 0),
 expense_date date NOT NULL DEFAULT CURRENT_DATE,
 notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_fleet_expenses_trip_idx ON public.transport_fleet_expenses(trip_id,expense_date DESC,created_at DESC);
ALTER TABLE public.transport_fleet_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_fleet_trips FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transport_fleet_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_fleet_expenses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.transport_fleet_trips FROM PUBLIC;
REVOKE ALL ON public.transport_fleet_expenses FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON public.transport_fleet_trips TO siteseva_app;
GRANT SELECT,INSERT ON public.transport_fleet_expenses TO siteseva_app;
DROP POLICY IF EXISTS transport_fleet_trip_scope ON public.transport_fleet_trips;
CREATE POLICY transport_fleet_trip_scope ON public.transport_fleet_trips FOR SELECT TO siteseva_app
USING (provider_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 OR EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN'));
DROP POLICY IF EXISTS transport_fleet_trip_insert ON public.transport_fleet_trips;
CREATE POLICY transport_fleet_trip_insert ON public.transport_fleet_trips FOR INSERT TO siteseva_app
WITH CHECK (provider_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=provider_user_id AND r.role_key='TRANSPORT_PROVIDER')
 AND EXISTS(SELECT 1 FROM marketplace_listings l WHERE l.id=vehicle_listing_id AND l.owner_user_id=provider_user_id AND l.status='APPROVED' AND l.category IN ('TRUCK','DUMPER','OTHER')));
DROP POLICY IF EXISTS transport_fleet_trip_update ON public.transport_fleet_trips;
CREATE POLICY transport_fleet_trip_update ON public.transport_fleet_trips FOR UPDATE TO siteseva_app
USING (provider_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid)
WITH CHECK (provider_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);
DROP POLICY IF EXISTS transport_fleet_expense_scope ON public.transport_fleet_expenses;
CREATE POLICY transport_fleet_expense_scope ON public.transport_fleet_expenses FOR SELECT TO siteseva_app
USING (EXISTS(SELECT 1 FROM transport_fleet_trips t WHERE t.id=trip_id AND (t.provider_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND r.role_key='SUPER_ADMIN'))));
DROP POLICY IF EXISTS transport_fleet_expense_insert ON public.transport_fleet_expenses;
CREATE POLICY transport_fleet_expense_insert ON public.transport_fleet_expenses FOR INSERT TO siteseva_app
WITH CHECK (created_by=NULLIF(current_setting('app.user_id',true),'')::uuid AND EXISTS(SELECT 1 FROM transport_fleet_trips t WHERE t.id=trip_id AND t.provider_user_id=created_by));
