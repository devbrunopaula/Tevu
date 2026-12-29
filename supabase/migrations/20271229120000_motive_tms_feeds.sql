-- Motive TMS-class feeds: drivers, live locations, HOS, DVIR, and fault alerts.
-- Idempotent. Apply on Dev only.

ALTER TABLE public.tenant_integrations
  DROP CONSTRAINT IF EXISTS tenant_integrations_status_check;

ALTER TABLE public.tenant_integrations
  ADD CONSTRAINT tenant_integrations_status_check
  CHECK (status IN ('disconnected', 'connected', 'error', 'pending', 'needs_reauth'));

ALTER TABLE public.tenant_integrations
  ADD COLUMN IF NOT EXISTS sync_cursors jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tenant_integrations
  ADD COLUMN IF NOT EXISTS sync_lock_until timestamptz;

ALTER TABLE public.tenant_integrations
  ADD COLUMN IF NOT EXISTS feed_status jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.tenant_integrations.sync_cursors IS
  'Per-feed incremental cursors (updated_after or date window). Service role writes.';

COMMENT ON COLUMN public.tenant_integrations.feed_status IS
  'Per-feed last result, including not_authorized when a Motive scope was not granted.';

ALTER TABLE public.integration_sync_logs
  DROP CONSTRAINT IF EXISTS integration_sync_logs_status_check;

ALTER TABLE public.integration_sync_logs
  ADD CONSTRAINT integration_sync_logs_status_check
  CHECK (status IN ('running', 'success', 'error', 'unauthorized'));

ALTER TABLE public.equipment_dvirs
  DROP CONSTRAINT IF EXISTS equipment_dvirs_inspection_type_check;

ALTER TABLE public.equipment_dvirs
  ADD CONSTRAINT equipment_dvirs_inspection_type_check
  CHECK (inspection_type IN ('pre_trip', 'post_trip', 'spot'));

ALTER TABLE public.equipment_dvirs
  ADD COLUMN IF NOT EXISTS motive_inspection_id text;

CREATE UNIQUE INDEX IF NOT EXISTS equipment_dvirs_tenant_motive_inspection_uidx
  ON public.equipment_dvirs (tenant_id, motive_inspection_id)
  WHERE motive_inspection_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS gps_breadcrumbs_motive_point_uidx
  ON public.gps_breadcrumbs (tenant_id, vehicle_id, recorded_at)
  WHERE source = 'motive';

-- ---------------------------------------------------------------------------
-- Driver links (match only; never creates a login)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.motive_driver_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_driver_id text NOT NULL CHECK (char_length(btrim(motive_driver_id)) BETWEEN 1 AND 40),
  user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  first_name text CHECK (first_name IS NULL OR char_length(first_name) <= 80),
  last_name text CHECK (last_name IS NULL OR char_length(last_name) <= 80),
  email text CHECK (email IS NULL OR char_length(email) <= 200),
  license_state text CHECK (license_state IS NULL OR license_state ~ '^[A-Z]{2}$'),
  status text CHECK (status IS NULL OR char_length(status) <= 40),
  matched_by text CHECK (matched_by IS NULL OR matched_by IN ('email', 'name')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_driver_id)
);

COMMENT ON TABLE public.motive_driver_links IS
  'Motive drivers matched to existing Tevu people by email or name. Sync never creates a login.';

CREATE INDEX IF NOT EXISTS motive_driver_links_tenant_user_idx
  ON public.motive_driver_links (tenant_id, user_id);

DROP TRIGGER IF EXISTS trg_motive_driver_links_set_updated_at ON public.motive_driver_links;
CREATE TRIGGER trg_motive_driver_links_set_updated_at
  BEFORE UPDATE ON public.motive_driver_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Live vehicle locations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.vehicle_live_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_vehicle_id text NOT NULL CHECK (char_length(btrim(motive_vehicle_id)) BETWEEN 1 AND 40),
  unit_id uuid REFERENCES public.equipment_units (id) ON DELETE SET NULL,
  vehicle_number text CHECK (vehicle_number IS NULL OR char_length(vehicle_number) <= 40),
  lat double precision NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lon double precision NOT NULL CHECK (lon >= -180 AND lon <= 180),
  speed_mph numeric(8, 2) CHECK (speed_mph IS NULL OR speed_mph >= 0),
  heading numeric(6, 2) CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360)),
  located_at timestamptz NOT NULL,
  description text CHECK (description IS NULL OR char_length(description) <= 240),
  motive_driver_id text CHECK (motive_driver_id IS NULL OR char_length(motive_driver_id) <= 40),
  driver_name text CHECK (driver_name IS NULL OR char_length(driver_name) <= 160),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_vehicle_id)
);

COMMENT ON TABLE public.vehicle_live_locations IS
  'Latest Motive GPS, speed, heading, and current driver for each vehicle.';

CREATE INDEX IF NOT EXISTS vehicle_live_locations_tenant_unit_idx
  ON public.vehicle_live_locations (tenant_id, vehicle_number);

DROP TRIGGER IF EXISTS trg_vehicle_live_locations_set_updated_at ON public.vehicle_live_locations;
CREATE TRIGGER trg_vehicle_live_locations_set_updated_at
  BEFORE UPDATE ON public.vehicle_live_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- HOS available time and driving periods
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.motive_available_time (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_driver_id text NOT NULL CHECK (char_length(btrim(motive_driver_id)) BETWEEN 1 AND 40),
  user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  driver_name text CHECK (driver_name IS NULL OR char_length(driver_name) <= 160),
  duty_status text CHECK (duty_status IS NULL OR char_length(duty_status) <= 40),
  drive_seconds integer CHECK (drive_seconds IS NULL OR drive_seconds >= 0),
  shift_seconds integer CHECK (shift_seconds IS NULL OR shift_seconds >= 0),
  cycle_seconds integer CHECK (cycle_seconds IS NULL OR cycle_seconds >= 0),
  break_seconds integer CHECK (break_seconds IS NULL OR break_seconds >= 0),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_driver_id)
);

COMMENT ON TABLE public.motive_available_time IS
  'Remaining Motive drive, shift, and cycle time in seconds.';

CREATE TABLE IF NOT EXISTS public.motive_driving_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  motive_period_id text NOT NULL CHECK (char_length(btrim(motive_period_id)) BETWEEN 1 AND 40),
  motive_driver_id text CHECK (motive_driver_id IS NULL OR char_length(motive_driver_id) <= 40),
  motive_vehicle_id text CHECK (motive_vehicle_id IS NULL OR char_length(motive_vehicle_id) <= 40),
  start_time timestamptz,
  end_time timestamptz,
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  status text CHECK (status IS NULL OR char_length(status) <= 40),
  period_type text CHECK (period_type IS NULL OR char_length(period_type) <= 40),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_period_id)
);

COMMENT ON TABLE public.motive_driving_periods IS
  'Motive driving periods imported for HOS context.';

DROP TRIGGER IF EXISTS trg_motive_driving_periods_set_updated_at ON public.motive_driving_periods;
CREATE TRIGGER trg_motive_driving_periods_set_updated_at
  BEFORE UPDATE ON public.motive_driving_periods
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Engine fault alerts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment_fault_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.equipment_units (id) ON DELETE SET NULL,
  motive_fault_id text NOT NULL CHECK (char_length(btrim(motive_fault_id)) BETWEEN 1 AND 40),
  code_label text CHECK (code_label IS NULL OR char_length(code_label) <= 80),
  code_description text CHECK (code_description IS NULL OR char_length(code_description) <= 400),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  fault_type text CHECK (fault_type IS NULL OR char_length(fault_type) <= 40),
  fmi text CHECK (fmi IS NULL OR char_length(fmi) <= 40),
  first_observed_at timestamptz,
  last_observed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, motive_fault_id)
);

COMMENT ON TABLE public.equipment_fault_alerts IS
  'Motive engine fault codes shown as maintenance alerts.';

CREATE INDEX IF NOT EXISTS equipment_fault_alerts_tenant_status_idx
  ON public.equipment_fault_alerts (tenant_id, status, last_observed_at DESC);

DROP TRIGGER IF EXISTS trg_equipment_fault_alerts_set_updated_at ON public.equipment_fault_alerts;
CREATE TRIGGER trg_equipment_fault_alerts_set_updated_at
  BEFORE UPDATE ON public.equipment_fault_alerts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.motive_driver_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_driver_links FORCE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_live_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_live_locations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.motive_available_time ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_available_time FORCE ROW LEVEL SECURITY;
ALTER TABLE public.motive_driving_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motive_driving_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_fault_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_fault_alerts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS motive_driver_links_select_member ON public.motive_driver_links;
CREATE POLICY motive_driver_links_select_member
  ON public.motive_driver_links FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_driver_links_write_office ON public.motive_driver_links;
CREATE POLICY motive_driver_links_write_office
  ON public.motive_driver_links FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_driver_links_platform_admin ON public.motive_driver_links;
CREATE POLICY motive_driver_links_platform_admin
  ON public.motive_driver_links FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS vehicle_live_locations_select_member ON public.vehicle_live_locations;
CREATE POLICY vehicle_live_locations_select_member
  ON public.vehicle_live_locations FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS vehicle_live_locations_write_office ON public.vehicle_live_locations;
CREATE POLICY vehicle_live_locations_write_office
  ON public.vehicle_live_locations FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS vehicle_live_locations_platform_admin ON public.vehicle_live_locations;
CREATE POLICY vehicle_live_locations_platform_admin
  ON public.vehicle_live_locations FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS motive_available_time_select_member ON public.motive_available_time;
CREATE POLICY motive_available_time_select_member
  ON public.motive_available_time FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_available_time_write_office ON public.motive_available_time;
CREATE POLICY motive_available_time_write_office
  ON public.motive_available_time FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_available_time_platform_admin ON public.motive_available_time;
CREATE POLICY motive_available_time_platform_admin
  ON public.motive_available_time FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS motive_driving_periods_select_member ON public.motive_driving_periods;
CREATE POLICY motive_driving_periods_select_member
  ON public.motive_driving_periods FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_driving_periods_write_office ON public.motive_driving_periods;
CREATE POLICY motive_driving_periods_write_office
  ON public.motive_driving_periods FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS motive_driving_periods_platform_admin ON public.motive_driving_periods;
CREATE POLICY motive_driving_periods_platform_admin
  ON public.motive_driving_periods FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS equipment_fault_alerts_select_member ON public.equipment_fault_alerts;
CREATE POLICY equipment_fault_alerts_select_member
  ON public.equipment_fault_alerts FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS equipment_fault_alerts_write_office ON public.equipment_fault_alerts;
CREATE POLICY equipment_fault_alerts_write_office
  ON public.equipment_fault_alerts FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND public.tenant_operating_mode(tenant_id) = 'own_authority'
  );

DROP POLICY IF EXISTS equipment_fault_alerts_platform_admin ON public.equipment_fault_alerts;
CREATE POLICY equipment_fault_alerts_platform_admin
  ON public.equipment_fault_alerts FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.motive_driver_links TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_live_locations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.motive_available_time TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.motive_driving_periods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_fault_alerts TO authenticated;
GRANT ALL ON TABLE public.motive_driver_links TO service_role;
GRANT ALL ON TABLE public.vehicle_live_locations TO service_role;
GRANT ALL ON TABLE public.motive_available_time TO service_role;
GRANT ALL ON TABLE public.motive_driving_periods TO service_role;
GRANT ALL ON TABLE public.equipment_fault_alerts TO service_role;
