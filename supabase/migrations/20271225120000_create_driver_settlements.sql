-- Driver settlements: pay plans, deduction rules, statements, and line items.
--
-- Every table is tenant-scoped with tenant_id and FORCE ROW LEVEL SECURITY.
-- Office roles (tenant_owner, dispatcher) manage statements. Drivers read only
-- their own statements. Money is integer US cents.
--
-- Idempotent: safe to re-apply on Dev.

-- ---------------------------------------------------------------------------
-- Pay plans
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.driver_pay_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  plan_type text NOT NULL CHECK (plan_type IN ('percent_of_gross', 'per_mile', 'flat_per_load')),
  driver_type text NOT NULL CHECK (driver_type IN ('owner_operator', 'company_driver', 'team')),
  percent_of_gross numeric(5, 2) CHECK (percent_of_gross IS NULL OR (percent_of_gross >= 0 AND percent_of_gross <= 100)),
  percent_of_fsc numeric(5, 2) CHECK (percent_of_fsc IS NULL OR (percent_of_fsc >= 0 AND percent_of_fsc <= 100)),
  percent_of_accessorials numeric(5, 2) CHECK (percent_of_accessorials IS NULL OR (percent_of_accessorials >= 0 AND percent_of_accessorials <= 100)),
  loaded_cents_per_mile bigint CHECK (loaded_cents_per_mile IS NULL OR loaded_cents_per_mile >= 0),
  empty_cents_per_mile bigint CHECK (empty_cents_per_mile IS NULL OR empty_cents_per_mile >= 0),
  flat_cents_per_load bigint CHECK (flat_cents_per_load IS NULL OR flat_cents_per_load >= 0),
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  assigned_driver_user_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.driver_pay_plans IS
  'Pay plan templates for a carrier: percent of gross, per mile, or flat rate per load.';

CREATE INDEX IF NOT EXISTS driver_pay_plans_tenant_id_idx ON public.driver_pay_plans (tenant_id);
CREATE INDEX IF NOT EXISTS driver_pay_plans_tenant_default_idx ON public.driver_pay_plans (tenant_id, is_default) WHERE is_default;

DROP TRIGGER IF EXISTS trg_driver_pay_plans_set_updated_at ON public.driver_pay_plans;
CREATE TRIGGER trg_driver_pay_plans_set_updated_at
  BEFORE UPDATE ON public.driver_pay_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Deduction rules and escrow
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.settlement_deduction_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('insurance', 'truck_lease', 'trailer_rent', 'eld_compliance', 'maintenance_escrow', 'advances', 'other')),
  frequency text NOT NULL CHECK (frequency IN ('per_settlement', 'weekly', 'monthly', 'one_time')),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  driver_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  driver_name text CHECK (driver_name IS NULL OR char_length(driver_name) <= 160),
  truck_label text CHECK (truck_label IS NULL OR char_length(truck_label) <= 40),
  is_active boolean NOT NULL DEFAULT true,
  is_escrow boolean NOT NULL DEFAULT false,
  escrow_balance_cents bigint NOT NULL DEFAULT 0 CHECK (escrow_balance_cents >= 0),
  escrow_history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(escrow_history) = 'array'),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.settlement_deduction_rules IS
  'Recurring and one-time deduction rules, including maintenance escrow balances.';

CREATE INDEX IF NOT EXISTS settlement_deduction_rules_tenant_id_idx ON public.settlement_deduction_rules (tenant_id);
CREATE INDEX IF NOT EXISTS settlement_deduction_rules_tenant_driver_idx ON public.settlement_deduction_rules (tenant_id, driver_user_id);

DROP TRIGGER IF EXISTS trg_settlement_deduction_rules_set_updated_at ON public.settlement_deduction_rules;
CREATE TRIGGER trg_settlement_deduction_rules_set_updated_at
  BEFORE UPDATE ON public.settlement_deduction_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Statements
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.driver_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  statement_number text NOT NULL CHECK (char_length(btrim(statement_number)) BETWEEN 1 AND 40),
  driver_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  driver_name text NOT NULL CHECK (char_length(btrim(driver_name)) BETWEEN 1 AND 160),
  truck_label text CHECK (truck_label IS NULL OR char_length(truck_label) <= 40),
  driver_type text NOT NULL CHECK (driver_type IN ('owner_operator', 'company_driver', 'team')),
  pay_plan_id uuid REFERENCES public.driver_pay_plans (id) ON DELETE SET NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid')),
  loads_count integer NOT NULL DEFAULT 0 CHECK (loads_count >= 0),
  gross_pay_cents bigint NOT NULL DEFAULT 0,
  additions_cents bigint NOT NULL DEFAULT 0,
  fuel_deductions_cents bigint NOT NULL DEFAULT 0,
  recurring_escrow_cents bigint NOT NULL DEFAULT 0,
  deductions_cents bigint NOT NULL DEFAULT 0,
  net_pay_cents bigint NOT NULL DEFAULT 0,
  payment_method text CHECK (payment_method IS NULL OR char_length(payment_method) <= 40),
  payment_reference text CHECK (payment_reference IS NULL OR char_length(payment_reference) <= 80),
  approved_at timestamptz,
  paid_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (period_end >= period_start),
  UNIQUE (tenant_id, statement_number)
);

COMMENT ON TABLE public.driver_settlements IS
  'One driver or truck settlement statement for a pay period.';

CREATE INDEX IF NOT EXISTS driver_settlements_tenant_id_idx ON public.driver_settlements (tenant_id);
CREATE INDEX IF NOT EXISTS driver_settlements_tenant_status_idx ON public.driver_settlements (tenant_id, status);
CREATE INDEX IF NOT EXISTS driver_settlements_tenant_driver_idx ON public.driver_settlements (tenant_id, driver_user_id);
CREATE INDEX IF NOT EXISTS driver_settlements_tenant_period_idx ON public.driver_settlements (tenant_id, period_start, period_end);

DROP TRIGGER IF EXISTS trg_driver_settlements_set_updated_at ON public.driver_settlements;
CREATE TRIGGER trg_driver_settlements_set_updated_at
  BEFORE UPDATE ON public.driver_settlements
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Line items
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.driver_settlement_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  settlement_id uuid NOT NULL REFERENCES public.driver_settlements (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('load', 'addition', 'fuel', 'recurring', 'escrow', 'one_time_deduction')),
  load_id uuid REFERENCES public.loads (id) ON DELETE SET NULL,
  fuel_purchase_id uuid REFERENCES public.fuel_purchases (id) ON DELETE SET NULL,
  deduction_rule_id uuid REFERENCES public.settlement_deduction_rules (id) ON DELETE SET NULL,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 240),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  included boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.driver_settlement_items IS
  'Load pay, additions, fuel, and deductions on one settlement statement.';

CREATE INDEX IF NOT EXISTS driver_settlement_items_tenant_id_idx ON public.driver_settlement_items (tenant_id);
CREATE INDEX IF NOT EXISTS driver_settlement_items_settlement_id_idx ON public.driver_settlement_items (settlement_id, sort_order);
CREATE INDEX IF NOT EXISTS driver_settlement_items_fuel_idx ON public.driver_settlement_items (tenant_id, fuel_purchase_id) WHERE fuel_purchase_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS driver_settlement_items_load_idx ON public.driver_settlement_items (tenant_id, load_id) WHERE load_id IS NOT NULL;

-- Keep child rows on the same company as the parent statement.
CREATE OR REPLACE FUNCTION public.settlement_item_same_company()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  parent_tenant uuid;
BEGIN
  SELECT tenant_id INTO parent_tenant
  FROM public.driver_settlements
  WHERE id = NEW.settlement_id;

  IF parent_tenant IS NULL OR parent_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'settlement items must belong to the same company as the statement'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_driver_settlement_items_same_company ON public.driver_settlement_items;
CREATE TRIGGER trg_driver_settlement_items_same_company
  BEFORE INSERT OR UPDATE ON public.driver_settlement_items
  FOR EACH ROW
  EXECUTE FUNCTION public.settlement_item_same_company();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.driver_pay_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_pay_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_deduction_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_deduction_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.driver_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_settlements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.driver_settlement_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_settlement_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS driver_pay_plans_select_office ON public.driver_pay_plans;
CREATE POLICY driver_pay_plans_select_office
  ON public.driver_pay_plans FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_pay_plans_select_driver ON public.driver_pay_plans;
CREATE POLICY driver_pay_plans_select_driver
  ON public.driver_pay_plans FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['driver'])
    AND (
      auth.uid() = ANY (assigned_driver_user_ids)
      OR is_default
    )
  );

DROP POLICY IF EXISTS driver_pay_plans_write_office ON public.driver_pay_plans;
CREATE POLICY driver_pay_plans_write_office
  ON public.driver_pay_plans FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_pay_plans_platform_admin ON public.driver_pay_plans;
CREATE POLICY driver_pay_plans_platform_admin
  ON public.driver_pay_plans FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS settlement_deduction_rules_select_office ON public.settlement_deduction_rules;
CREATE POLICY settlement_deduction_rules_select_office
  ON public.settlement_deduction_rules FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS settlement_deduction_rules_select_driver ON public.settlement_deduction_rules;
CREATE POLICY settlement_deduction_rules_select_driver
  ON public.settlement_deduction_rules FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['driver'])
    AND driver_user_id = auth.uid()
  );

DROP POLICY IF EXISTS settlement_deduction_rules_write_office ON public.settlement_deduction_rules;
CREATE POLICY settlement_deduction_rules_write_office
  ON public.settlement_deduction_rules FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS settlement_deduction_rules_platform_admin ON public.settlement_deduction_rules;
CREATE POLICY settlement_deduction_rules_platform_admin
  ON public.settlement_deduction_rules FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS driver_settlements_select_office ON public.driver_settlements;
CREATE POLICY driver_settlements_select_office
  ON public.driver_settlements FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_settlements_select_driver ON public.driver_settlements;
CREATE POLICY driver_settlements_select_driver
  ON public.driver_settlements FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['driver'])
    AND driver_user_id = auth.uid()
  );

DROP POLICY IF EXISTS driver_settlements_write_office ON public.driver_settlements;
CREATE POLICY driver_settlements_write_office
  ON public.driver_settlements FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_settlements_platform_admin ON public.driver_settlements;
CREATE POLICY driver_settlements_platform_admin
  ON public.driver_settlements FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS driver_settlement_items_select_office ON public.driver_settlement_items;
CREATE POLICY driver_settlement_items_select_office
  ON public.driver_settlement_items FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_settlement_items_select_driver ON public.driver_settlement_items;
CREATE POLICY driver_settlement_items_select_driver
  ON public.driver_settlement_items FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['driver'])
    AND EXISTS (
      SELECT 1
      FROM public.driver_settlements AS statement
      WHERE statement.id = settlement_id
        AND statement.tenant_id = driver_settlement_items.tenant_id
        AND statement.driver_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS driver_settlement_items_write_office ON public.driver_settlement_items;
CREATE POLICY driver_settlement_items_write_office
  ON public.driver_settlement_items FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS driver_settlement_items_platform_admin ON public.driver_settlement_items;
CREATE POLICY driver_settlement_items_platform_admin
  ON public.driver_settlement_items FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.driver_pay_plans FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.settlement_deduction_rules FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.driver_settlements FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.driver_settlement_items FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.driver_pay_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.settlement_deduction_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.driver_settlements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.driver_settlement_items TO authenticated;

REVOKE ALL ON FUNCTION public.settlement_item_same_company() FROM PUBLIC;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.driver_pay_plans');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.settlement_deduction_rules');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.driver_settlements');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.driver_settlement_items');
  ELSE
    GRANT ALL ON TABLE public.driver_pay_plans TO service_role;
    GRANT ALL ON TABLE public.settlement_deduction_rules TO service_role;
    GRANT ALL ON TABLE public.driver_settlements TO service_role;
    GRANT ALL ON TABLE public.driver_settlement_items TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Public API scopes
-- ---------------------------------------------------------------------------

-- Add scopes through public.api_scopes when that table exists.
-- Never recreate api_keys_scopes_check once the lookup table is present.
DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_scopes') IS NOT NULL THEN
    INSERT INTO public.api_scopes (scope)
    VALUES
    ('settlements:read'),
    ('settlements:write')
    ON CONFLICT (scope) DO NOTHING;
  END IF;

  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.api_scopes') IS NULL THEN
    RETURN;
  END IF;

  SELECT con.conname INTO constraint_name
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;
END
$$;

