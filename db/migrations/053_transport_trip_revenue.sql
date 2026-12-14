-- Add agreed revenue to transport trips for per-trip operating results.
ALTER TABLE public.transport_fleet_trips ADD COLUMN IF NOT EXISTS revenue_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (revenue_amount >= 0);
