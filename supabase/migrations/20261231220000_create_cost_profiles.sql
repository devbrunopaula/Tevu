-- Workspace cost profile inputs for Profit Map and load margin analysis.

CREATE TABLE IF NOT EXISTS public.cost_profiles (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo', 'fleet')),
  estimated_annual_miles numeric(12, 2) NOT NULL DEFAULT 110000 CHECK (estimated_annual_miles > 0),
  insurance_monthly numeric(12, 2) NOT NULL DEFAULT 1150 CHECK (insurance_monthly >= 0),
  permits_annual numeric(12, 2) NOT NULL DEFAULT 2800 CHECK (permits_annual >= 0),
  truck_trailer_payment_monthly numeric(12, 2) NOT NULL DEFAULT 2850 CHECK (truck_trailer_payment_monthly >= 0),
  eld_software_monthly numeric(12, 2) NOT NULL DEFAULT 320 CHECK (eld_software_monthly >= 0),
  fuel_price_per_gallon numeric(8, 4) NOT NULL DEFAULT 3.85 CHECK (fuel_price_per_gallon > 0),
  fuel_mpg numeric(8, 4) NOT NULL DEFAULT 6.8 CHECK (fuel_mpg > 0),
  maintenance_per_mile numeric(8, 4) NOT NULL DEFAULT 0.22 CHECK (maintenance_per_mile >= 0),
  tires_per_mile numeric(8, 4) NOT NULL DEFAULT 0.08 CHECK (tires_per_mile >= 0),
  driver_pay_per_mile numeric(8, 4) NOT NULL DEFAULT 0.45 CHECK (driver_pay_per_mile >= 0),
  target_margin_percent numeric(5, 2) NOT NULL DEFAULT 30 CHECK (target_margin_percent >= 0 AND target_margin_percent <= 60),
  solo_all_other_per_mile numeric(8, 4) NOT NULL DEFAULT 1.29 CHECK (solo_all_other_per_mile >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cost_profiles IS 'Owner-configured operating costs for break-even and target rate calculations.';
COMMENT ON COLUMN public.cost_profiles.mode IS 'solo quick entry or fleet itemized breakdown.';
COMMENT ON COLUMN public.cost_profiles.solo_all_other_per_mile IS 'Solo quick setup: insurance, permits, maintenance, and fixed costs per mile.';

CREATE TRIGGER trg_cost_profiles_set_updated_at
  BEFORE UPDATE ON public.cost_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cost_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY cost_profiles_select_member
  ON public.cost_profiles FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.user_tenant_ids()));

CREATE POLICY cost_profiles_insert_owner
  ON public.cost_profiles FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]));

CREATE POLICY cost_profiles_update_owner
  ON public.cost_profiles FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]));

CREATE POLICY cost_profiles_platform_admin
  ON public.cost_profiles FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.cost_profiles FROM PUBLIC;
REVOKE ALL ON TABLE public.cost_profiles FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cost_profiles TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.cost_profiles');
  ELSE
    GRANT ALL ON TABLE public.cost_profiles TO service_role;
  END IF;
END
$$;