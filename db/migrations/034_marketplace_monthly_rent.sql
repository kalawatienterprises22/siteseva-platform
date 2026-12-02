-- Add monthly machine rental pricing. Existing listings remain unchanged.
ALTER TABLE marketplace_listings
  ADD COLUMN IF NOT EXISTS monthly_rate numeric(12,2)
  CHECK (monthly_rate IS NULL OR monthly_rate >= 0);
