-- Monthly fuel stock ledger per machine assignment/site.
-- Opening stock is entered by the machine owner for each calendar month.
-- Daily purchases and tank readings are stored with the approved daily report revision.
CREATE TABLE IF NOT EXISTS public.machine_assignment_monthly_fuel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
  month_start date NOT NULL CHECK (EXTRACT(DAY FROM month_start)=1),
  opening_stock_litres numeric(12,2) NOT NULL CHECK (opening_stock_litres >= 0 AND opening_stock_litres <= 1000000),
  created_by uuid NOT NULL REFERENCES public.app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, month_start)
);
CREATE INDEX IF NOT EXISTS machine_assignment_monthly_fuel_assignment_month_idx
  ON public.machine_assignment_monthly_fuel (assignment_id, month_start DESC);
