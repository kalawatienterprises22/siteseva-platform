-- Additive, rights-aware Smart Parts Finder foundation.
CREATE TABLE IF NOT EXISTS spare_parts_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  make text NOT NULL CHECK (length(trim(make)) BETWEEN 2 AND 80),
  model text NOT NULL CHECK (length(trim(model)) BETWEEN 2 AND 100),
  part_number text NOT NULL CHECK (length(trim(part_number)) BETWEEN 1 AND 100),
  part_name text NOT NULL CHECK (length(trim(part_name)) BETWEEN 2 AND 180),
  description text NOT NULL DEFAULT '',
  serial_numbers text[] NOT NULL DEFAULT '{}',
  serial_range_note text,
  image_url text,
  diagram_url text,
  diagram_part_label text,
  source_name text NOT NULL,
  source_reference text,
  rights_basis text NOT NULL CHECK (rights_basis IN ('MANUFACTURER_AUTHORIZED','LICENSED_IMAGE','DEALER_SUBMITTED','USER_SUBMITTED','ORIGINAL_ARTWORK')),
  rights_reference text NOT NULL,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','UNVERIFIED')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','PAUSED')),
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(make, model, part_number, source_reference)
);
CREATE INDEX IF NOT EXISTS spare_parts_catalog_public_idx ON spare_parts_catalog(status, make, model, part_number);
CREATE INDEX IF NOT EXISTS spare_parts_catalog_name_idx ON spare_parts_catalog USING gin (to_tsvector('simple', part_name || ' ' || description));
GRANT SELECT ON spare_parts_catalog TO siteseva_app;
GRANT INSERT, UPDATE ON spare_parts_catalog TO siteseva_app;
ALTER TABLE spare_parts_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY spare_parts_public_read ON spare_parts_catalog FOR SELECT TO siteseva_app USING (status = 'APPROVED' OR created_by = nullif(current_setting('app.user_id', true), '')::uuid OR current_setting('app.is_super_admin', true) = 'true');
CREATE POLICY spare_parts_owner_insert ON spare_parts_catalog FOR INSERT TO siteseva_app WITH CHECK (created_by = nullif(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY spare_parts_admin_update ON spare_parts_catalog FOR UPDATE TO siteseva_app USING (current_setting('app.is_super_admin', true) = 'true');
