-- SITE SEVA Preview: two-party machine assignment ledger. This records claims and payment acknowledgements; it does not move money.
CREATE TABLE IF NOT EXISTS public.machine_ledger_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES public.machine_assignments(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES public.app_users(id),
 entry_type text NOT NULL CHECK (entry_type IN ('RENT_CHARGE','DIESEL_CHARGE','DRIVER_WAGE','OTHER_CHARGE','PAYMENT')),
 payer_side text NOT NULL CHECK (payer_side IN ('OWNER','CONTRACTOR')),
 amount numeric(14,2) NOT NULL CHECK (amount > 0),
 currency text NOT NULL DEFAULT 'INR' CHECK (currency='INR'),
 entry_date date NOT NULL DEFAULT CURRENT_DATE,
 description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','DISPUTED')),
 response_note text,
 responded_by uuid REFERENCES public.app_users(id),
 responded_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT machine_ledger_response_consistency CHECK (
  (status='PENDING' AND responded_by IS NULL AND responded_at IS NULL)
  OR (status IN ('CONFIRMED','DISPUTED') AND responded_by IS NOT NULL AND responded_at IS NOT NULL)
 )
);
CREATE INDEX IF NOT EXISTS machine_ledger_assignment_date_idx ON public.machine_ledger_entries(assignment_id,entry_date DESC,created_at DESC);
ALTER TABLE public.machine_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_ledger_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.machine_ledger_entries FROM PUBLIC;
REVOKE ALL ON public.machine_ledger_entries FROM siteseva_app;
GRANT SELECT,INSERT ON public.machine_ledger_entries TO siteseva_app;
GRANT UPDATE(status,response_note,responded_by,responded_at) ON public.machine_ledger_entries TO siteseva_app;
DROP POLICY IF EXISTS machine_ledger_select_party ON public.machine_ledger_entries;
CREATE POLICY machine_ledger_select_party ON public.machine_ledger_entries FOR SELECT TO siteseva_app
USING (EXISTS (
 SELECT 1 FROM public.machine_assignments a
 WHERE a.id=machine_ledger_entries.assignment_id
 AND (a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
  OR EXISTS (SELECT 1 FROM public.app_org_memberships m WHERE m.organization_id=a.contractor_organization_id AND m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE'))
));
DROP POLICY IF EXISTS machine_ledger_insert_party ON public.machine_ledger_entries;
CREATE POLICY machine_ledger_insert_party ON public.machine_ledger_entries FOR INSERT TO siteseva_app
WITH CHECK (
 created_by=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND status='PENDING' AND responded_by IS NULL AND responded_at IS NULL
 AND EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=assignment_id
  AND ((payer_side='OWNER' AND a.owner_user_id=created_by)
   OR (payer_side='CONTRACTOR' AND EXISTS (SELECT 1 FROM public.app_org_memberships m WHERE m.organization_id=a.contractor_organization_id AND m.user_id=created_by AND m.membership_status='ACTIVE'))))
);
DROP POLICY IF EXISTS machine_ledger_counterparty_decision ON public.machine_ledger_entries;
CREATE POLICY machine_ledger_counterparty_decision ON public.machine_ledger_entries FOR UPDATE TO siteseva_app
USING (
 status='PENDING' AND created_by<>NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.machine_assignments a WHERE a.id=assignment_id
  AND (a.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid
   OR EXISTS (SELECT 1 FROM public.app_org_memberships m WHERE m.organization_id=a.contractor_organization_id AND m.user_id=NULLIF(current_setting('app.user_id',true),'')::uuid AND m.membership_status='ACTIVE')))
)
WITH CHECK (
 status IN ('CONFIRMED','DISPUTED')
 AND responded_by=NULLIF(current_setting('app.user_id',true),'')::uuid
 AND responded_at IS NOT NULL
);
