-- Machine fuel-efficiency configuration: owner-controlled, auditable, and scoped to each listing.
ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS fuel_efficiency_lph numeric(10,2)
  CHECK (fuel_efficiency_lph IS NULL OR fuel_efficiency_lph BETWEEN 0.01 AND 1000);
