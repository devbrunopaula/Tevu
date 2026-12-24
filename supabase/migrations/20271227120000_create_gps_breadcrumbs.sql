-- GPS breadcrumbs from hardware trackers, plus ELD trip odometer snapshots.
-- Every table is tenant-scoped with tenant_id and FORCE ROW LEVEL SECURITY.
-- Idempotent: safe to re-apply on Dev.

CREATE TABLE IF NOT EXISTS public.gps_breadcrumbs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  vehicle_id text NOT NULL CHECK (char_length(btrim(vehicle_id)) BETWEEN 1 AND 80),
  lat double precision NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng double precision NOT NULL CHECK (lng >= -180 AND lng <= 180),
  recorded_at timestamptz NOT NULL,
  speed_mph numeric(8, 2) CHECK (speed_mph IS NULL OR speed_mph >= 0),
  heading numeric(6, 2) CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360)),
  odometer numeric(12, 1) CHECK (odometer IS NULL OR odometer >= 0),
  ignition boolean,
  source text CHECK (source IS NULL OR char_length(source) <= 40),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.gps_breadcrumbs IS
  'Tenant-scoped GPS points from Teltonika/Traccar, Geotab, Samsara, Motive, and similar trackers.';

CREATE INDEX IF NOT EXISTS gps_breadcrumbs_tenant_id_idx ON public.gps_breadcrumbs (tenant_id);
CREATE INDEX IF NOT EXISTS gps_breadcrumbs_tenant_vehicle_recorded_idx
  ON public.gps_breadcrumbs (tenant_id, vehicle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS gps_breadcrumbs_tenant_recorded_idx
  ON public.gps_breadcrumbs (tenant_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.ifta_trip_odometers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  log_date date NOT NULL,
  start_odometer numeric(12, 1) CHECK (start_odometer IS NULL OR start_odometer >= 0),
  end_odometer numeric(12, 1) CHECK (end_odometer IS NULL OR end_odometer >= 0),
  distance_miles numeric(12, 1) CHECK (distance_miles IS NULL OR distance_miles >= 0),
  shipping_docs text CHECK (shipping_docs IS NULL OR char_length(shipping_docs) <= 160),
  vehicle_id text CHECK (vehicle_id IS NULL OR char_length(vehicle_id) <= 80),
  source text NOT NULL DEFAULT 'motive_eld_pdf' CHECK (char_length(source) <= 40),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.ifta_trip_odometers IS
  'Daily start and end odometers imported from ELD PDFs for IFTA mileage.';

CREATE INDEX IF NOT EXISTS ifta_trip_odometers_tenant_id_idx ON public.ifta_trip_odometers (tenant_id);
CREATE INDEX IF NOT EXISTS ifta_trip_odometers_tenant_date_idx ON public.ifta_trip_odometers (tenant_id, log_date DESC);

DROP TRIGGER IF EXISTS trg_ifta_trip_odometers_set_updated_at ON public.ifta_trip_odometers;
CREATE TRIGGER trg_ifta_trip_odometers_set_updated_at
  BEFORE UPDATE ON public.ifta_trip_odometers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.gps_breadcrumbs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_breadcrumbs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ifta_trip_odometers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ifta_trip_odometers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gps_breadcrumbs_select_member ON public.gps_breadcrumbs;
CREATE POLICY gps_breadcrumbs_select_member
  ON public.gps_breadcrumbs FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS gps_breadcrumbs_insert_office ON public.gps_breadcrumbs;
CREATE POLICY gps_breadcrumbs_insert_office
  ON public.gps_breadcrumbs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS gps_breadcrumbs_platform_admin ON public.gps_breadcrumbs;
CREATE POLICY gps_breadcrumbs_platform_admin
  ON public.gps_breadcrumbs FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS ifta_trip_odometers_select_member ON public.ifta_trip_odometers;
CREATE POLICY ifta_trip_odometers_select_member
  ON public.ifta_trip_odometers FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS ifta_trip_odometers_write_office ON public.ifta_trip_odometers;
CREATE POLICY ifta_trip_odometers_write_office
  ON public.ifta_trip_odometers FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS ifta_trip_odometers_platform_admin ON public.ifta_trip_odometers;
CREATE POLICY ifta_trip_odometers_platform_admin
  ON public.ifta_trip_odometers FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.gps_breadcrumbs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.ifta_trip_odometers FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.gps_breadcrumbs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ifta_trip_odometers TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.gps_breadcrumbs');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.ifta_trip_odometers');
  ELSE
    GRANT ALL ON TABLE public.gps_breadcrumbs TO service_role;
    GRANT ALL ON TABLE public.ifta_trip_odometers TO service_role;
  END IF;
END
$$;

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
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

  ALTER TABLE public.api_keys
    ADD CONSTRAINT api_keys_scopes_check CHECK (
      cardinality(scopes) BETWEEN 1 AND 14
      AND scopes <@ ARRAY[
        'loads:read',
        'loads:write',
        'documents:read',
        'documents:write',
        'costs:read',
        'costs:write',
        'settlements:read',
        'settlements:write',
        'equipment:read',
        'equipment:write',
        'ifta:read',
        'eld:write',
        'telematics:write'
      ]::text[]
    );
END
$$;
