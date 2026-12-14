-- Allow drivers to read only transport trips assigned to their own account.
CREATE POLICY transport_fleet_trip_driver_read ON public.transport_fleet_trips FOR SELECT TO siteseva_app
USING (driver_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);
