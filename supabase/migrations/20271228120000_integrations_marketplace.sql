-- Integrations Marketplace: operating mode, tenant-scoped OAuth connections,
-- sync logs, staging rows, and IFTA state mileage imported from telematics.
--
-- Token columns stay on tenant_integrations so the row is unique per provider,
-- but authenticated clients cannot SELECT those columns. Server routes read
-- and write tokens with the service role after encrypting them with AES-256-GCM.
--
-- Idempotent: safe to re-apply on Dev.

-- ---------------------------------------------------------------------------
-- Operating mode
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS operating_mode text NOT NULL DEFAULT 'leased_on';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'tenants_operating_mode_check'
      AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_operating_mode_check
      CHECK (operating_mode IN ('own_authority', 'leased_on'));
  END IF;
END
$$;

COMMENT ON COLUMN public.tenants.operating_mode IS
  'own_authority: full independent owner-operator. leased_on: leased-on account. ELD marketplace apps require own_authority. Defaults to leased_on.';

CREATE OR REPLACE FUNCTION public.tenant_operating_mode(p_tenant_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT tenant.operating_mode
  FROM public.tenants AS tenant
  WHERE tenant.id = p_tenant_id;
$$;

COMMENT ON FUNCTION public.tenant_operating_mode(uuid) IS
  'Returns operating_mode for a tenant. Used by integration RLS without recursive tenant reads.';

REVOKE ALL ON FUNCTION public.tenant_operating_mode(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tenant_operating_mode(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.tenant_operating_mode(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenant_operating_mode(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.update_workspace_operating_mode(p_tenant_id uuid, p_mode text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'missing_workspace';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('own_authority', 'leased_on') THEN
    RAISE EXCEPTION 'invalid_operating_mode';
  END IF;
  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner']::text[]) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.tenants
  SET operating_mode = p_mode
  WHERE id = p_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_workspace_operating_mode(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_workspace_operating_mode(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_workspace_operating_mode(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Connections
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tenant_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('motive', 'samsara', 'quickbooks', 'comdata', 'efs_wex', 'dat_one')),
  status text NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected', 'connected', 'error', 'pending')),
  external_company_id text CHECK (external_company_id IS NULL OR char_length(external_company_id) <= 80),
  external_company_name text CHECK (external_company_name IS NULL OR char_length(external_company_name) <= 200),
  scopes text[] NOT NULL DEFAULT '{}'::text[],
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_expires_at timestamptz,
  sync_settings jsonb NOT NULL DEFAULT '{"vehicles":true,"ifta":true,"fuel":true,"hos":false,"frequency":"manual"}'::jsonb,
  last_synced_at timestamptz,
  connected_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, provider)
);

COMMENT ON TABLE public.tenant_integrations IS
  'One OAuth connection per provider for a company. Token columns are service-role only.';

COMMENT ON COLUMN public.tenant_integrations.access_token_encrypted IS
  'AES-256-GCM ciphertext. Never grant SELECT to authenticated or anon.';

COMMENT ON COLUMN public.tenant_integrations.refresh_token_encrypted IS
  'AES-256-GCM ciphertext. Never grant SELECT to authenticated or anon.';

CREATE INDEX IF NOT EXISTS tenant_integrations_tenant_id_idx ON public.tenant_integrations (tenant_id);

DROP TRIGGER IF EXISTS trg_tenant_integrations_set_updated_at ON public.tenant_integrations;
CREATE TRIGGER trg_tenant_integrations_set_updated_at
  BEFORE UPDATE ON public.tenant_integrations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tenant_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_integrations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_integrations_select_office ON public.tenant_integrations;
CREATE POLICY tenant_integrations_select_office
  ON public.tenant_integrations FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    AND (
      provider NOT IN ('motive', 'samsara')
      OR public.tenant_operating_mode(tenant_id) = 'own_authority'
    )
  );

DROP POLICY IF EXISTS tenant_integrations_write_owner ON public.tenant_integrations;
CREATE POLICY tenant_integrations_write_owner
  ON public.tenant_integrations FOR ALL TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
    AND (
      provider NOT IN ('motive', 'samsara')
      OR public.tenant_operating_mode(tenant_id) = 'own_authority'
    )
  )
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
    AND (
      provider NOT IN ('motive', 'samsara')
      OR public.tenant_operating_mode(tenant_id) = 'own_authority'
    )
  );

DROP POLICY IF EXISTS tenant_integrations_platform_admin ON public.tenant_integrations;
CREATE POLICY tenant_integrations_platform_admin
  ON public.tenant_integrations FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.tenant_integrations FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_integrations FROM anon;
REVOKE ALL ON TABLE public.tenant_integrations FROM authenticated;
GRANT SELECT (
  id,
  tenant_id,
  provider,
  status,
  external_company_id,
  external_company_name,
  scopes,
  token_expires_at,
  sync_settings,
  last_synced_at,
  connected_by,
  created_at,
  updated_at
) ON TABLE public.tenant_integrations TO authenticated;
GRANT INSERT (
  id,
  tenant_id,
  provider,
  status,
  external_company_id,
  external_company_name,
  scopes,
  sync_settings,
  last_synced_at,
  connected_by
) ON TABLE public.tenant_integrations TO authenticated;
GRANT UPDATE (
  status,
  external_company_id,
  external_company_name,
  scopes,
  sync_settings,
  last_synced_at,
  connected_by,
  updated_at
) ON TABLE public.tenant_integrations TO authenticated;
GRANT DELETE ON TABLE public.tenant_integrations TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.tenant_integrations');
  ELSE
    GRANT ALL ON TABLE public.tenant_integrations TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Sync logs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES public.tenant_integrations (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 40),
  feed text NOT NULL CHECK (char_length(feed) BETWEEN 1 AND 40),
  status text NOT NULL CHECK (status IN ('running', 'success', 'error')),
  records_upserted integer NOT NULL DEFAULT 0 CHECK (records_upserted >= 0),
  error text CHECK (error IS NULL OR char_length(error) <= 2000),
  started_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  finished_at timestamptz
);

COMMENT ON TABLE public.integration_sync_logs IS
  'One row per feed sync attempt. Visible to office roles of the owning company.';

CREATE INDEX IF NOT EXISTS integration_sync_logs_tenant_started_idx
  ON public.integration_sync_logs (tenant_id, started_at DESC);
CREATE INDEX IF NOT EXISTS integration_sync_logs_integration_idx
  ON public.integration_sync_logs (integration_id, started_at DESC);

ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_sync_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integration_sync_logs_select_office ON public.integration_sync_logs;
CREATE POLICY integration_sync_logs_select_office
  ON public.integration_sync_logs FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS integration_sync_logs_write_owner ON public.integration_sync_logs;
CREATE POLICY integration_sync_logs_write_owner
  ON public.integration_sync_logs FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS integration_sync_logs_platform_admin ON public.integration_sync_logs;
CREATE POLICY integration_sync_logs_platform_admin
  ON public.integration_sync_logs FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.integration_sync_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.integration_sync_logs TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.integration_sync_logs');
  ELSE
    GRANT ALL ON TABLE public.integration_sync_logs TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Staging for feeds that do not map cleanly
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.integration_sync_staging (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES public.tenant_integrations (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 40),
  feed text NOT NULL CHECK (char_length(feed) BETWEEN 1 AND 40),
  external_id text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 120),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, provider, feed, external_id)
);

COMMENT ON TABLE public.integration_sync_staging IS
  'Raw partner rows kept when a feed does not map cleanly onto an existing Tevu table.';

CREATE INDEX IF NOT EXISTS integration_sync_staging_tenant_feed_idx
  ON public.integration_sync_staging (tenant_id, provider, feed);

DROP TRIGGER IF EXISTS trg_integration_sync_staging_set_updated_at ON public.integration_sync_staging;
CREATE TRIGGER trg_integration_sync_staging_set_updated_at
  BEFORE UPDATE ON public.integration_sync_staging
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.integration_sync_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_sync_staging FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integration_sync_staging_select_office ON public.integration_sync_staging;
CREATE POLICY integration_sync_staging_select_office
  ON public.integration_sync_staging FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS integration_sync_staging_write_owner ON public.integration_sync_staging;
CREATE POLICY integration_sync_staging_write_owner
  ON public.integration_sync_staging FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS integration_sync_staging_platform_admin ON public.integration_sync_staging;
CREATE POLICY integration_sync_staging_platform_admin
  ON public.integration_sync_staging FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.integration_sync_staging FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.integration_sync_staging TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.integration_sync_staging');
  ELSE
    GRANT ALL ON TABLE public.integration_sync_staging TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- IFTA state mileage
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.ifta_state_mileage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 40),
  external_id text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 160),
  jurisdiction text CHECK (jurisdiction IS NULL OR jurisdiction ~ '^[A-Z]{2}$'),
  miles numeric(12, 1) CHECK (miles IS NULL OR miles >= 0),
  vehicle_external_id text CHECK (vehicle_external_id IS NULL OR char_length(vehicle_external_id) <= 80),
  period_start date,
  period_end date,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, provider, external_id)
);

COMMENT ON TABLE public.ifta_state_mileage IS
  'State mileage imported from telematics IFTA reports. Isolated by tenant_id.';

CREATE INDEX IF NOT EXISTS ifta_state_mileage_tenant_period_idx
  ON public.ifta_state_mileage (tenant_id, period_start DESC);

DROP TRIGGER IF EXISTS trg_ifta_state_mileage_set_updated_at ON public.ifta_state_mileage;
CREATE TRIGGER trg_ifta_state_mileage_set_updated_at
  BEFORE UPDATE ON public.ifta_state_mileage
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ifta_state_mileage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ifta_state_mileage FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ifta_state_mileage_select_member ON public.ifta_state_mileage;
CREATE POLICY ifta_state_mileage_select_member
  ON public.ifta_state_mileage FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS ifta_state_mileage_write_office ON public.ifta_state_mileage;
CREATE POLICY ifta_state_mileage_write_office
  ON public.ifta_state_mileage FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS ifta_state_mileage_platform_admin ON public.ifta_state_mileage;
CREATE POLICY ifta_state_mileage_platform_admin
  ON public.ifta_state_mileage FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.ifta_state_mileage FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ifta_state_mileage TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.ifta_state_mileage');
  ELSE
    GRANT ALL ON TABLE public.ifta_state_mileage TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Idempotent partner IDs on existing tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.equipment_units
  ADD COLUMN IF NOT EXISTS motive_vehicle_id text;

CREATE UNIQUE INDEX IF NOT EXISTS equipment_units_tenant_motive_vehicle_uidx
  ON public.equipment_units (tenant_id, motive_vehicle_id)
  WHERE motive_vehicle_id IS NOT NULL;

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS motive_fuel_purchase_id text;

CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_motive_fuel_uidx
  ON public.fuel_purchases (tenant_id, motive_fuel_purchase_id)
  WHERE motive_fuel_purchase_id IS NOT NULL;

ALTER TABLE public.ifta_trip_odometers
  ADD COLUMN IF NOT EXISTS motive_trip_id text;

CREATE UNIQUE INDEX IF NOT EXISTS ifta_trip_odometers_tenant_motive_trip_uidx
  ON public.ifta_trip_odometers (tenant_id, motive_trip_id)
  WHERE motive_trip_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Public API scope
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  constraint_name text;
BEGIN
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

ALTER TABLE public.api_keys
  ADD CONSTRAINT api_keys_scopes_check CHECK (
    cardinality(scopes) BETWEEN 1 AND 16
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
      'telematics:write',
      'freight_intel:read',
      'freight_intel:write',
      'integrations:read'
    ]::text[]
  );
