-- Stamp Motive-sourced module rows, log conflict merges, and store per-load state miles.
-- Idempotent. Apply on Dev only.

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.fuel_purchases
  DROP CONSTRAINT IF EXISTS fuel_purchases_source_check;

ALTER TABLE public.fuel_purchases
  ADD CONSTRAINT fuel_purchases_source_check
  CHECK (source IN ('manual', 'motive', 'motive_eld_pdf', 'receipt', 'fuel_card'));

ALTER TABLE public.fuel_purchases
  DROP CONSTRAINT IF EXISTS fuel_purchases_external_id_check;

ALTER TABLE public.fuel_purchases
  ADD CONSTRAINT fuel_purchases_external_id_check
  CHECK (external_id IS NULL OR char_length(btrim(external_id)) BETWEEN 1 AND 80);

ALTER TABLE public.fuel_purchases
  DROP CONSTRAINT IF EXISTS fuel_purchases_notes_check;

ALTER TABLE public.fuel_purchases
  ADD CONSTRAINT fuel_purchases_notes_check
  CHECK (notes IS NULL OR char_length(notes) <= 2000);

CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_source_external_uidx
  ON public.fuel_purchases (tenant_id, source, external_id)
  WHERE external_id IS NOT NULL;

UPDATE public.fuel_purchases
SET source = 'motive',
    external_id = COALESCE(external_id, motive_fuel_purchase_id)
WHERE motive_fuel_purchase_id IS NOT NULL
  AND source IS DISTINCT FROM 'motive';

ALTER TABLE public.equipment_units
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

ALTER TABLE public.equipment_units
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE public.equipment_units
  DROP CONSTRAINT IF EXISTS equipment_units_source_check;

ALTER TABLE public.equipment_units
  ADD CONSTRAINT equipment_units_source_check
  CHECK (source IN ('manual', 'motive'));

ALTER TABLE public.equipment_units
  DROP CONSTRAINT IF EXISTS equipment_units_external_id_check;

ALTER TABLE public.equipment_units
  ADD CONSTRAINT equipment_units_external_id_check
  CHECK (external_id IS NULL OR char_length(btrim(external_id)) BETWEEN 1 AND 80);

CREATE UNIQUE INDEX IF NOT EXISTS equipment_units_tenant_source_external_uidx
  ON public.equipment_units (tenant_id, source, external_id)
  WHERE external_id IS NOT NULL;

UPDATE public.equipment_units
SET source = 'motive',
    external_id = COALESCE(external_id, motive_vehicle_id)
WHERE motive_vehicle_id IS NOT NULL
  AND source IS DISTINCT FROM 'motive';

ALTER TABLE public.equipment_dvirs
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

ALTER TABLE public.equipment_dvirs
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE public.equipment_dvirs
  DROP CONSTRAINT IF EXISTS equipment_dvirs_source_check;

ALTER TABLE public.equipment_dvirs
  ADD CONSTRAINT equipment_dvirs_source_check
  CHECK (source IN ('manual', 'motive'));

ALTER TABLE public.equipment_dvirs
  DROP CONSTRAINT IF EXISTS equipment_dvirs_external_id_check;

ALTER TABLE public.equipment_dvirs
  ADD CONSTRAINT equipment_dvirs_external_id_check
  CHECK (external_id IS NULL OR char_length(btrim(external_id)) BETWEEN 1 AND 80);

UPDATE public.equipment_dvirs
SET source = 'motive',
    external_id = COALESCE(external_id, motive_inspection_id)
WHERE motive_inspection_id IS NOT NULL
  AND source IS DISTINCT FROM 'motive';

ALTER TABLE public.ifta_trip_odometers
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE public.ifta_trip_odometers
  ADD COLUMN IF NOT EXISTS jurisdiction text;

ALTER TABLE public.ifta_trip_odometers
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.ifta_trip_odometers
  DROP CONSTRAINT IF EXISTS ifta_trip_odometers_external_id_check;

ALTER TABLE public.ifta_trip_odometers
  ADD CONSTRAINT ifta_trip_odometers_external_id_check
  CHECK (external_id IS NULL OR char_length(btrim(external_id)) BETWEEN 1 AND 80);

ALTER TABLE public.ifta_trip_odometers
  DROP CONSTRAINT IF EXISTS ifta_trip_odometers_jurisdiction_check;

ALTER TABLE public.ifta_trip_odometers
  ADD CONSTRAINT ifta_trip_odometers_jurisdiction_check
  CHECK (jurisdiction IS NULL OR jurisdiction ~ '^[A-Z]{2}$');

ALTER TABLE public.ifta_trip_odometers
  DROP CONSTRAINT IF EXISTS ifta_trip_odometers_notes_check;

ALTER TABLE public.ifta_trip_odometers
  ADD CONSTRAINT ifta_trip_odometers_notes_check
  CHECK (notes IS NULL OR char_length(notes) <= 2000);

UPDATE public.ifta_trip_odometers
SET source = 'motive',
    external_id = COALESCE(external_id, motive_trip_id)
WHERE motive_trip_id IS NOT NULL
  AND source IS DISTINCT FROM 'motive';

ALTER TABLE public.ifta_state_mileage
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

ALTER TABLE public.ifta_state_mileage
  DROP CONSTRAINT IF EXISTS ifta_state_mileage_source_check;

ALTER TABLE public.ifta_state_mileage
  ADD CONSTRAINT ifta_state_mileage_source_check
  CHECK (source IN ('manual', 'motive'));

UPDATE public.ifta_state_mileage
SET source = 'motive'
WHERE provider = 'motive'
  AND source IS DISTINCT FROM 'motive';

ALTER TABLE public.equipment_fault_alerts
  DROP CONSTRAINT IF EXISTS equipment_fault_alerts_motive_fault_id_check;

ALTER TABLE public.equipment_fault_alerts
  ADD CONSTRAINT equipment_fault_alerts_motive_fault_id_check
  CHECK (char_length(btrim(motive_fault_id)) BETWEEN 1 AND 80);

ALTER TABLE public.equipment_fault_alerts
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'motive';

ALTER TABLE public.equipment_fault_alerts
  ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE public.equipment_fault_alerts
  ADD COLUMN IF NOT EXISTS alert_kind text NOT NULL DEFAULT 'fault';

ALTER TABLE public.equipment_fault_alerts
  DROP CONSTRAINT IF EXISTS equipment_fault_alerts_source_check;

ALTER TABLE public.equipment_fault_alerts
  ADD CONSTRAINT equipment_fault_alerts_source_check
  CHECK (source IN ('motive'));

ALTER TABLE public.equipment_fault_alerts
  DROP CONSTRAINT IF EXISTS equipment_fault_alerts_alert_kind_check;

ALTER TABLE public.equipment_fault_alerts
  ADD CONSTRAINT equipment_fault_alerts_alert_kind_check
  CHECK (alert_kind IN ('fault', 'dvir'));

UPDATE public.equipment_fault_alerts
SET external_id = COALESCE(external_id, motive_fault_id)
WHERE external_id IS NULL;

CREATE TABLE IF NOT EXISTS public.ifta_load_state_miles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  load_id uuid NOT NULL REFERENCES public.loads (id) ON DELETE CASCADE,
  jurisdiction text NOT NULL CHECK (jurisdiction ~ '^[A-Z]{2}$'),
  miles numeric(12, 1) NOT NULL CHECK (miles >= 0),
  source text NOT NULL DEFAULT 'motive' CHECK (source IN ('manual', 'motive')),
  external_id text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 160),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, load_id, jurisdiction, source)
);

COMMENT ON TABLE public.ifta_load_state_miles IS
  'State miles for a load whose pickup-to-delivery window overlaps Motive IFTA trips.';

CREATE INDEX IF NOT EXISTS ifta_load_state_miles_tenant_load_idx
  ON public.ifta_load_state_miles (tenant_id, load_id);

DROP TRIGGER IF EXISTS trg_ifta_load_state_miles_set_updated_at ON public.ifta_load_state_miles;
CREATE TRIGGER trg_ifta_load_state_miles_set_updated_at
  BEFORE UPDATE ON public.ifta_load_state_miles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.motive_merge_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  feed text NOT NULL CHECK (char_length(feed) BETWEEN 1 AND 40),
  record_table text NOT NULL CHECK (char_length(record_table) BETWEEN 1 AND 80),
  record_id uuid NOT NULL,
  external_id text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 160),
  match_key text NOT NULL CHECK (char_length(match_key) BETWEEN 1 AND 240),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.motive_merge_logs IS
  'Manual rows linked to a Motive record. Motive stays the source of truth.';

CREATE INDEX IF NOT EXISTS motive_merge_logs_tenant_created_idx
  ON public.motive_merge_logs (tenant_id, created_at DESC);

ALTER TABLE public.ifta_load_state_miles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ifta_load_state_miles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.motive_merge_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_merge_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ifta_load_state_miles_select_member ON public.ifta_load_state_miles;
CREATE POLICY ifta_load_state_miles_select_member
  ON public.ifta_load_state_miles FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS ifta_load_state_miles_write_office ON public.ifta_load_state_miles;
CREATE POLICY ifta_load_state_miles_write_office
  ON public.ifta_load_state_miles FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS ifta_load_state_miles_platform_admin ON public.ifta_load_state_miles;
CREATE POLICY ifta_load_state_miles_platform_admin
  ON public.ifta_load_state_miles FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS motive_merge_logs_select_office ON public.motive_merge_logs;
CREATE POLICY motive_merge_logs_select_office
  ON public.motive_merge_logs FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_merge_logs_platform_admin ON public.motive_merge_logs;
CREATE POLICY motive_merge_logs_platform_admin
  ON public.motive_merge_logs FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.ifta_load_state_miles FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.motive_merge_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ifta_load_state_miles TO authenticated;
GRANT SELECT ON TABLE public.motive_merge_logs TO authenticated;
GRANT ALL ON TABLE public.ifta_load_state_miles TO service_role;
GRANT ALL ON TABLE public.motive_merge_logs TO service_role;
