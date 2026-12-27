-- Tenant-scoped diesel and other fuel card purchases for Fuel & IFTA.

CREATE TABLE IF NOT EXISTS public.fuel_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  purchased_at timestamptz NOT NULL,
  gallons numeric(12, 3) NOT NULL CHECK (gallons > 0),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  fuel_type text NOT NULL DEFAULT 'diesel' CHECK (fuel_type IN ('diesel', 'def', 'gasoline')),
  vendor text CHECK (vendor IS NULL OR char_length(vendor) <= 120),
  jurisdiction text CHECK (jurisdiction IS NULL OR jurisdiction ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.fuel_purchases IS 'Fuel card purchases for MPG and cost reporting. Money is integer US cents.';
COMMENT ON COLUMN public.fuel_purchases.total_cents IS 'Purchase total in integer US cents for the quantity on the line.';

CREATE INDEX fuel_purchases_tenant_purchased_idx ON public.fuel_purchases (tenant_id, purchased_at DESC);

CREATE TRIGGER trg_fuel_purchases_set_updated_at
  BEFORE UPDATE ON public.fuel_purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.fuel_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_purchases FORCE ROW LEVEL SECURITY;

CREATE POLICY fuel_purchases_select_member
  ON public.fuel_purchases FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY fuel_purchases_write_owner_dispatcher
  ON public.fuel_purchases FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY fuel_purchases_update_owner_dispatcher
  ON public.fuel_purchases FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY fuel_purchases_delete_owner
  ON public.fuel_purchases FOR DELETE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY fuel_purchases_platform_admin
  ON public.fuel_purchases FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.fuel_purchases FROM PUBLIC;
REVOKE ALL ON TABLE public.fuel_purchases FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fuel_purchases TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.fuel_purchases');
  ELSE
    GRANT ALL ON TABLE public.fuel_purchases TO service_role;
  END IF;
END
$$;