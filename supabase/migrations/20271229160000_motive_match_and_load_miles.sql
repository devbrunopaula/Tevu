-- Motive match review, vehicle-move log, ELD load miles, and HOS violations.
-- Idempotent. Apply on Dev only.

ALTER TABLE public.motive_driver_links
  DROP CONSTRAINT IF EXISTS motive_driver_links_matched_by_check;

ALTER TABLE public.motive_driver_links
  ADD CONSTRAINT motive_driver_links_matched_by_check
  CHECK (matched_by IS NULL OR matched_by IN ('email', 'username', 'phone', 'name'));

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS eld_loaded_miles numeric(10, 2);

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS eld_deadhead_miles numeric(10, 2);

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS eld_miles_status text;

ALTER TABLE public.loads
  DROP CONSTRAINT IF EXISTS loads_eld_miles_status_check;

ALTER TABLE public.loads
  ADD CONSTRAINT loads_eld_miles_status_check
  CHECK (eld_miles_status IS NULL OR eld_miles_status IN ('pending', 'ready', 'missing'));

ALTER TABLE public.loads
  DROP CONSTRAINT IF EXISTS loads_eld_loaded_miles_check;

ALTER TABLE public.loads
  ADD CONSTRAINT loads_eld_loaded_miles_check
  CHECK (eld_loaded_miles IS NULL OR eld_loaded_miles >= 0);

ALTER TABLE public.loads
  DROP CONSTRAINT IF EXISTS loads_eld_deadhead_miles_check;

ALTER TABLE public.loads
  ADD CONSTRAINT loads_eld_deadhead_miles_check
  CHECK (eld_deadhead_miles IS NULL OR eld_deadhead_miles >= 0);

COMMENT ON COLUMN public.loads.eld_miles_status IS
  'ready when Motive readings produced miles. missing stays visible as Missing ELD data. Never stored as zero to hide a gap.';

CREATE TABLE IF NOT EXISTS public.motive_match_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('truck', 'driver')),
  motive_id text NOT NULL CHECK (char_length(btrim(motive_id)) BETWEEN 1 AND 40),
  reason text NOT NULL CHECK (reason IN ('ambiguous', 'move')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
  candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, kind, motive_id)
);

COMMENT ON TABLE public.motive_match_reviews IS
  'Ambiguous Motive truck or driver matches. Sync does not guess.';

DROP TRIGGER IF EXISTS trg_motive_match_reviews_set_updated_at ON public.motive_match_reviews;
CREATE TRIGGER trg_motive_match_reviews_set_updated_at
  BEFORE UPDATE ON public.motive_match_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.motive_vehicle_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_vehicle_id text NOT NULL CHECK (char_length(btrim(motive_vehicle_id)) BETWEEN 1 AND 40),
  from_unit_id uuid REFERENCES public.equipment_units (id) ON DELETE SET NULL,
  to_unit_id uuid NOT NULL REFERENCES public.equipment_units (id) ON DELETE CASCADE,
  confirmed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.motive_vehicle_moves IS
  'Confirmed moves of a Motive vehicle ID from one Tevu truck to another.';

CREATE TABLE IF NOT EXISTS public.motive_hos_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_violation_id text NOT NULL CHECK (char_length(btrim(motive_violation_id)) BETWEEN 1 AND 40),
  motive_driver_id text CHECK (motive_driver_id IS NULL OR char_length(motive_driver_id) <= 40),
  violation_type text CHECK (violation_type IS NULL OR char_length(violation_type) <= 80),
  name text CHECK (name IS NULL OR char_length(name) <= 160),
  start_time timestamptz,
  end_time timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_violation_id)
);

DROP TRIGGER IF EXISTS trg_motive_hos_violations_set_updated_at ON public.motive_hos_violations;
CREATE TRIGGER trg_motive_hos_violations_set_updated_at
  BEFORE UPDATE ON public.motive_hos_violations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP INDEX IF EXISTS public.equipment_units_tenant_motive_vehicle_uidx;
CREATE UNIQUE INDEX equipment_units_tenant_motive_vehicle_uidx
  ON public.equipment_units (tenant_id, motive_vehicle_id)
  WHERE motive_vehicle_id IS NOT NULL AND status <> 'inactive';

ALTER TABLE public.tenant_integrations
  ADD COLUMN IF NOT EXISTS webhook_status text;

ALTER TABLE public.tenant_integrations
  DROP CONSTRAINT IF EXISTS tenant_integrations_webhook_status_check;

ALTER TABLE public.tenant_integrations
  ADD CONSTRAINT tenant_integrations_webhook_status_check
  CHECK (webhook_status IS NULL OR webhook_status IN ('registered', 'polling', 'error'));

ALTER TABLE public.motive_match_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_match_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE public.motive_vehicle_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_vehicle_moves FORCE ROW LEVEL SECURITY;
ALTER TABLE public.motive_hos_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_hos_violations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS motive_match_reviews_select_office ON public.motive_match_reviews;
CREATE POLICY motive_match_reviews_select_office
  ON public.motive_match_reviews FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_match_reviews_write_owner ON public.motive_match_reviews;
CREATE POLICY motive_match_reviews_write_owner
  ON public.motive_match_reviews FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_match_reviews_platform_admin ON public.motive_match_reviews;
CREATE POLICY motive_match_reviews_platform_admin
  ON public.motive_match_reviews FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS motive_vehicle_moves_select_office ON public.motive_vehicle_moves;
CREATE POLICY motive_vehicle_moves_select_office
  ON public.motive_vehicle_moves FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_vehicle_moves_platform_admin ON public.motive_vehicle_moves;
CREATE POLICY motive_vehicle_moves_platform_admin
  ON public.motive_vehicle_moves FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS motive_hos_violations_select_member ON public.motive_hos_violations;
CREATE POLICY motive_hos_violations_select_member
  ON public.motive_hos_violations FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_hos_violations_platform_admin ON public.motive_hos_violations;
CREATE POLICY motive_hos_violations_platform_admin
  ON public.motive_hos_violations FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.motive_match_reviews FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.motive_vehicle_moves FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.motive_hos_violations FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.motive_match_reviews TO authenticated;
GRANT SELECT ON TABLE public.motive_vehicle_moves TO authenticated;
GRANT SELECT ON TABLE public.motive_hos_violations TO authenticated;
GRANT ALL ON TABLE public.motive_match_reviews TO service_role;
GRANT ALL ON TABLE public.motive_vehicle_moves TO service_role;
GRANT ALL ON TABLE public.motive_hos_violations TO service_role;
