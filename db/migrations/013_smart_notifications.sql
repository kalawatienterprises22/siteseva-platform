-- SITE SEVA Smart Category-wise & Location-based Notifications
-- Additive migration: preserves all existing tables, rows, and policies.
BEGIN;

CREATE TABLE IF NOT EXISTS marketplace_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_key text NOT NULL UNIQUE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES marketplace_categories(id) ON DELETE RESTRICT,
  subcategory_key text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE(category_id, subcategory_key)
);
CREATE TABLE IF NOT EXISTS marketplace_service_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subcategory_id uuid NOT NULL REFERENCES marketplace_subcategories(id) ON DELETE RESTRICT,
  service_key text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE(subcategory_id, service_key)
);
CREATE TABLE IF NOT EXISTS member_category_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES marketplace_categories(id) ON DELETE RESTRICT,
  subcategory_id uuid REFERENCES marketplace_subcategories(id) ON DELETE RESTRICT,
  service_type_id uuid REFERENCES marketplace_service_types(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, category_id, subcategory_id, service_type_id)
);
CREATE TABLE IF NOT EXISTS member_service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  area_type text NOT NULL CHECK (area_type IN ('RADIUS','DISTRICT','STATE','ALL_INDIA')),
  state_code text,
  state_name text,
  district text,
  pincode text,
  center_lat double precision,
  center_lon double precision,
  radius_km integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((center_lat IS NULL OR center_lat BETWEEN -90 AND 90) AND (center_lon IS NULL OR center_lon BETWEEN -180 AND 180)),
  CHECK (radius_km IS NULL OR radius_km BETWEEN 1 AND 500)
);
CREATE TABLE IF NOT EXISTS member_notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category_id uuid REFERENCES marketplace_categories(id) ON DELETE CASCADE,
  subcategory_id uuid REFERENCES marketplace_subcategories(id) ON DELETE CASCADE,
  notifications_enabled boolean NOT NULL DEFAULT true,
  paused_until timestamptz,
  quiet_start time,
  quiet_end time,
  nearby_enabled boolean NOT NULL DEFAULT true,
  all_india_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, category_id, subcategory_id)
);
CREATE TABLE IF NOT EXISTS membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_key text NOT NULL UNIQUE,
  name text NOT NULL,
  is_premium boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  entitlements jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS member_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES membership_plans(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('PENDING','ACTIVE','PAST_DUE','CANCELLED','EXPIRED')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS requirement_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES app_organizations(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 5 AND 200),
  description text NOT NULL DEFAULT '',
  category_id uuid NOT NULL REFERENCES marketplace_categories(id) ON DELETE RESTRICT,
  subcategory_id uuid REFERENCES marketplace_subcategories(id) ON DELETE RESTRICT,
  service_type_id uuid REFERENCES marketplace_service_types(id) ON DELETE RESTRICT,
  quantity numeric CHECK (quantity IS NULL OR quantity > 0),
  quantity_unit text,
  location_text text NOT NULL,
  state_code text NOT NULL,
  state_name text NOT NULL,
  district text,
  pincode text,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  geo_scope text NOT NULL CHECK (geo_scope IN ('RADIUS','STATE','MULTI_STATE','ALL_INDIA')),
  radius_km integer,
  target_states text[] NOT NULL DEFAULT '{}',
  visibility_tier text NOT NULL DEFAULT 'BASIC' CHECK (visibility_tier IN ('BASIC','PREMIUM')),
  contact_preference text NOT NULL DEFAULT 'IN_PLATFORM' CHECK (contact_preference IN ('IN_PLATFORM','REQUEST_CONTACT','PHONE_WITH_CONSENT')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT','PUBLISHED','FILLED','CLOSED','EXPIRED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((geo_scope <> 'RADIUS') OR (radius_km IN (25,50,60,100,200,500))),
  CHECK ((geo_scope <> 'MULTI_STATE') OR cardinality(target_states) > 0),
  CHECK (expires_at > starts_at)
);
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_post_id uuid NOT NULL REFERENCES requirement_posts(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  notification_type text NOT NULL DEFAULT 'REQUIREMENT_MATCH',
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'UNREAD' CHECK (status IN ('UNREAD','READ','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE(requirement_post_id, recipient_user_id, notification_type)
);
CREATE TABLE IF NOT EXISTS notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('WEB_PUSH','IN_APP')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','SENT','FAILED','SKIPPED')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(notification_id, channel)
);
CREATE TABLE IF NOT EXISTS notification_delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel text NOT NULL,
  provider_message_id text,
  delivery_status text NOT NULL CHECK (delivery_status IN ('QUEUED','SENT','DELIVERED','OPENED','FAILED','UNAVAILABLE')),
  provider_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh_key text NOT NULL,
  auth_key text NOT NULL,
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS requirement_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_post_id uuid NOT NULL REFERENCES requirement_posts(id) ON DELETE CASCADE,
  applicant_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  message text NOT NULL DEFAULT '',
  quoted_amount numeric CHECK (quoted_amount IS NULL OR quoted_amount >= 0),
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','SHORTLISTED','ACCEPTED','REJECTED','WITHDRAWN')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(requirement_post_id, applicant_user_id)
);

INSERT INTO marketplace_categories(category_key,name,sort_order) VALUES
 ('MACHINERY','Machinery & Equipment',1),('DRIVERS','Drivers & Operators',2),
 ('CONTRACTORS','Contractors & Work',3),('MATERIALS','Construction Materials',4),
 ('LABOUR','Labour & Manpower',5),('TRANSPORT','Transport & Logistics',6),
 ('SPARES','Spare Parts & Repairs',7),('ENGINEERING','Engineering Services',8),
 ('RMC','Concrete & RMC',9),('TOOLS','Tools & Site Services',10),('OTHER','Other Services',99)
ON CONFLICT(category_key) DO NOTHING;

INSERT INTO marketplace_subcategories(category_id,subcategory_key,name,sort_order)
SELECT c.id,v.k,v.n,v.s FROM (VALUES
 ('MACHINERY','JCB','JCB',1),('MACHINERY','POCLAIN','Poclain / Excavator',2),('MACHINERY','HYDRA','Hydra',3),('MACHINERY','CRANE','Crane',4),('MACHINERY','DUMPER','Dumper',5),('MACHINERY','AJAX','Ajax / Mixer',6),
 ('DRIVERS','JCB_DRIVER','JCB Driver',1),('DRIVERS','POCLAIN_OPERATOR','Poclain Operator',2),('DRIVERS','CRANE_OPERATOR','Crane Operator',3),('DRIVERS','DUMPER_DRIVER','Dumper Driver',4),('DRIVERS','HEAVY_DRIVER','Heavy Vehicle Driver',5),
 ('CONTRACTORS','CIVIL','Civil Contractor',1),('CONTRACTORS','ROAD','Road Contractor',2),('CONTRACTORS','BUILDING','Building Contractor',3),('CONTRACTORS','SUB_CONTRACTOR','Sub Contractor',4),('CONTRACTORS','LABOUR_CONTRACTOR','Labour Contractor',5),
 ('MATERIALS','AGGREGATE','Gitti / Aggregate',1),('MATERIALS','SAND','Sand',2),('MATERIALS','CEMENT','Cement',3),('MATERIALS','STEEL','TMT / Steel',4),('MATERIALS','RMC','Ready Mix Concrete',5),('MATERIALS','BRICKS','Bricks & Blocks',6),
 ('LABOUR','MASON','Mason',1),('LABOUR','HELPER','Helper',2),('LABOUR','WELDER','Welder',3),('LABOUR','ELECTRICIAN','Electrician',4),('LABOUR','BAR_BENDER','Bar Bender',5),
 ('TRANSPORT','TRUCK','Truck',1),('TRANSPORT','TRAILER','Trailer',2),('TRANSPORT','TRACTOR','Tractor',3),('TRANSPORT','DUMPER','Dumper Transport',4),
 ('SPARES','HYDRAULIC','Hydraulic Parts',1),('SPARES','ENGINE','Engine Parts',2),('SPARES','FILTERS','Filters',3),('SPARES','REPAIR','Repair Services',4),
 ('ENGINEERING','CIVIL_ENGINEER','Civil Engineer',1),('ENGINEERING','STRUCTURAL','Structural Engineer',2),('ENGINEERING','SURVEYOR','Surveyor',3),
 ('RMC','READY_MIX','Ready Mix Concrete',1),('RMC','PUMP','Concrete Pump',2),('RMC','BATCHING','Batching Plant',3),
 ('TOOLS','SCAFFOLDING','Scaffolding',1),('TOOLS','SHUTTERING','Shuttering',2),('TOOLS','GENERATOR','Generator',3)
) v(ck,k,n,s) JOIN marketplace_categories c ON c.category_key=v.ck
ON CONFLICT(category_id,subcategory_key) DO NOTHING;

INSERT INTO membership_plans(plan_key,name,is_premium,entitlements) VALUES
 ('FREE','Free',false,'{"basic_marketplace":true,"premium_leads":false,"full_requirement_details":false,"quotation_access":false}'::jsonb),
 ('PREMIUM','Premium',true,'{"basic_marketplace":true,"premium_leads":true,"full_requirement_details":true,"quotation_access":true}'::jsonb)
ON CONFLICT(plan_key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_member_category_match ON member_category_services(category_id,subcategory_id,service_type_id,is_active,user_id);
CREATE INDEX IF NOT EXISTS idx_member_service_area_state ON member_service_areas(state_code,district,is_active,user_id);
CREATE INDEX IF NOT EXISTS idx_member_service_area_geo ON member_service_areas(center_lat,center_lon) WHERE is_active AND center_lat IS NOT NULL AND center_lon IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_member_preferences_user ON member_notification_preferences(user_id,category_id,subcategory_id);
CREATE INDEX IF NOT EXISTS idx_member_subscriptions_active ON member_subscriptions(user_id,status,starts_at,ends_at);
CREATE INDEX IF NOT EXISTS idx_requirement_post_geo ON requirement_posts(state_code,district,category_id,subcategory_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_requirement_post_created ON requirement_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_pending ON notification_outbox(status,next_attempt_at) WHERE status IN ('PENDING','FAILED');
CREATE INDEX IF NOT EXISTS idx_delivery_logs_notification ON notification_delivery_logs(notification_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id,is_active);
CREATE INDEX IF NOT EXISTS idx_requirement_applications_post ON requirement_applications(requirement_post_id,status,created_at DESC);

ALTER TABLE member_category_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE requirement_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE requirement_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY member_category_services_self ON member_category_services FOR ALL
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY member_service_areas_self ON member_service_areas FOR ALL
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY member_notification_preferences_self ON member_notification_preferences FOR ALL
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY member_subscriptions_self_read ON member_subscriptions FOR SELECT
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY requirement_posts_owner_read ON requirement_posts FOR SELECT
 USING(owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true'
 OR EXISTS(SELECT 1 FROM notifications n WHERE n.requirement_post_id=requirement_posts.id AND n.recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY requirement_posts_owner_insert ON requirement_posts FOR INSERT
 WITH CHECK(owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid);
CREATE POLICY requirement_posts_owner_update ON requirement_posts FOR UPDATE
 USING(owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY notifications_recipient_read ON notifications FOR SELECT
 USING(recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY notifications_recipient_update ON notifications FOR UPDATE
 USING(recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY notification_outbox_admin ON notification_outbox FOR ALL
 USING(current_setting('app.is_super_admin',true)='true')
 WITH CHECK(current_setting('app.is_super_admin',true)='true');
CREATE POLICY notification_delivery_logs_admin ON notification_delivery_logs FOR SELECT
 USING(current_setting('app.is_super_admin',true)='true' OR EXISTS(SELECT 1 FROM notifications n WHERE n.id=notification_delivery_logs.notification_id AND n.recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY push_subscriptions_self ON push_subscriptions FOR ALL
 USING(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');
CREATE POLICY requirement_applications_scope ON requirement_applications FOR ALL
 USING(applicant_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR EXISTS(SELECT 1 FROM requirement_posts p WHERE p.id=requirement_post_id AND p.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid) OR current_setting('app.is_super_admin',true)='true')
 WITH CHECK(applicant_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid OR current_setting('app.is_super_admin',true)='true');

GRANT SELECT ON marketplace_categories,marketplace_subcategories,marketplace_service_types TO siteseva_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON member_category_services,member_service_areas,member_notification_preferences,push_subscriptions TO siteseva_app;
GRANT SELECT,INSERT,UPDATE ON requirement_posts,notifications,requirement_applications TO siteseva_app;
GRANT SELECT,INSERT,UPDATE ON notification_outbox,notification_delivery_logs TO siteseva_app;
GRANT SELECT ON membership_plans,member_subscriptions TO siteseva_app;

COMMIT;