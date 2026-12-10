-- Record the evidence used when an administrator verifies machine/serial fitment.
ALTER TABLE spare_parts_catalog
  ADD COLUMN IF NOT EXISTS verification_reference text;
