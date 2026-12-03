-- Snapshot the owner's expected fuel-efficiency benchmark per assignment/month.
ALTER TABLE public.machine_assignment_monthly_fuel
  ADD COLUMN IF NOT EXISTS benchmark_lph numeric(10,2)
  CHECK (benchmark_lph IS NULL OR benchmark_lph BETWEEN 0.01 AND 1000);
