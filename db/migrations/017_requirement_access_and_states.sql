-- Requirement detail access audit and state master for deterministic multi-state matching.
BEGIN;
CREATE TABLE IF NOT EXISTS marketplace_states(
 state_code text PRIMARY KEY,
 state_name text NOT NULL UNIQUE,
 is_active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0
);
INSERT INTO marketplace_states(state_code,state_name,sort_order) VALUES
('AN','Andaman and Nicobar Islands',1),('AP','Andhra Pradesh',2),('AR','Arunachal Pradesh',3),('AS','Assam',4),('BR','Bihar',5),('CH','Chandigarh',6),('CT','Chhattisgarh',7),('DN','Dadra and Nagar Haveli and Daman and Diu',8),('DL','Delhi',9),('GA','Goa',10),('GJ','Gujarat',11),('HR','Haryana',12),('HP','Himachal Pradesh',13),('JK','Jammu and Kashmir',14),('JH','Jharkhand',15),('KA','Karnataka',16),('KL','Kerala',17),('LA','Ladakh',18),('LD','Lakshadweep',19),('MP','Madhya Pradesh',20),('MH','Maharashtra',21),('MN','Manipur',22),('ML','Meghalaya',23),('MZ','Mizoram',24),('NL','Nagaland',25),('OD','Odisha',26),('PB','Punjab',27),('PY','Puducherry',28),('RJ','Rajasthan',29),('SK','Sikkim',30),('TN','Tamil Nadu',31),('TG','Telangana',32),('TR','Tripura',33),('UP','Uttar Pradesh',34),('UK','Uttarakhand',35),('WB','West Bengal',36)
ON CONFLICT(state_code) DO NOTHING;
CREATE TABLE IF NOT EXISTS requirement_access_logs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requirement_post_id uuid NOT NULL REFERENCES requirement_posts(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 access_type text NOT NULL CHECK(access_type IN ('DETAIL_VIEW','APPLICATION')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_requirement_access_post ON requirement_access_logs(requirement_post_id,access_type,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requirement_access_user ON requirement_access_logs(user_id,created_at DESC);
ALTER TABLE requirement_access_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY requirement_access_self_insert ON requirement_access_logs FOR INSERT
 WITH CHECK(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY requirement_access_self_or_admin_read ON requirement_access_logs FOR SELECT
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY notifications_admin_dispatch_insert ON notifications FOR INSERT
 WITH CHECK(current_setting('app.is_super_admin',true)='true');
GRANT SELECT ON marketplace_states TO siteseva_app;
GRANT SELECT,INSERT ON requirement_access_logs TO siteseva_app;
COMMIT;