-- Daily state-level retail diesel snapshots plus tenant map preferences.
-- Shared prices are readable by any signed-in user. Preference rows stay tenant-scoped.

CREATE TABLE IF NOT EXISTS public.state_diesel_prices (
  state_code text NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  as_of_date date NOT NULL,
  pump_price numeric(6, 3) NOT NULL CHECK (pump_price > 0),
  ifta_tax_rate numeric(6, 4) NOT NULL CHECK (ifta_tax_rate >= 0),
  net_after_ifta numeric(6, 3) NOT NULL,
  change_7d numeric(6, 3),
  source text NOT NULL CHECK (source IN ('oilpriceapi', 'eia_fallback')),
  synced_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (state_code, as_of_date)
);

COMMENT ON TABLE public.state_diesel_prices IS
  'Daily retail diesel averages by state, DC, and the U.S. national benchmark (state_code US).';

CREATE INDEX IF NOT EXISTS state_diesel_prices_as_of_date_desc_idx
  ON public.state_diesel_prices (as_of_date DESC, state_code);

CREATE TABLE IF NOT EXISTS public.diesel_price_sync_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  last_synced_at timestamptz,
  last_manual_sync_at timestamptz,
  last_source text CHECK (last_source IS NULL OR last_source IN ('oilpriceapi', 'eia_fallback')),
  last_as_of_date date,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.diesel_price_sync_state IS
  'Singleton sync clock for the diesel price map refresh cooldown.';

INSERT INTO public.diesel_price_sync_state (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tenant_diesel_map_preferences (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  price_mode text NOT NULL DEFAULT 'pump' CHECK (price_mode IN ('pump', 'net')),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.tenant_diesel_map_preferences IS
  'Per-company diesel map display preference. Isolated by tenant_id.';

ALTER TABLE public.state_diesel_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.state_diesel_prices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.diesel_price_sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diesel_price_sync_state FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_diesel_map_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_diesel_map_preferences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS state_diesel_prices_select_authenticated ON public.state_diesel_prices;
CREATE POLICY state_diesel_prices_select_authenticated
  ON public.state_diesel_prices FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS diesel_price_sync_state_select_authenticated ON public.diesel_price_sync_state;
CREATE POLICY diesel_price_sync_state_select_authenticated
  ON public.diesel_price_sync_state FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS tenant_diesel_map_preferences_select_member ON public.tenant_diesel_map_preferences;
CREATE POLICY tenant_diesel_map_preferences_select_member
  ON public.tenant_diesel_map_preferences FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS tenant_diesel_map_preferences_insert_member ON public.tenant_diesel_map_preferences;
CREATE POLICY tenant_diesel_map_preferences_insert_member
  ON public.tenant_diesel_map_preferences FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS tenant_diesel_map_preferences_update_member ON public.tenant_diesel_map_preferences;
CREATE POLICY tenant_diesel_map_preferences_update_member
  ON public.tenant_diesel_map_preferences FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS tenant_diesel_map_preferences_platform_admin ON public.tenant_diesel_map_preferences;
CREATE POLICY tenant_diesel_map_preferences_platform_admin
  ON public.tenant_diesel_map_preferences FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.state_diesel_prices FROM PUBLIC;
REVOKE ALL ON TABLE public.state_diesel_prices FROM anon;
GRANT SELECT ON TABLE public.state_diesel_prices TO authenticated;

REVOKE ALL ON TABLE public.diesel_price_sync_state FROM PUBLIC;
REVOKE ALL ON TABLE public.diesel_price_sync_state FROM anon;
GRANT SELECT ON TABLE public.diesel_price_sync_state TO authenticated;

REVOKE ALL ON TABLE public.tenant_diesel_map_preferences FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_diesel_map_preferences FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tenant_diesel_map_preferences TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.state_diesel_prices');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.diesel_price_sync_state');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.tenant_diesel_map_preferences');
  ELSE
    GRANT ALL ON TABLE public.state_diesel_prices TO service_role;
    GRANT ALL ON TABLE public.diesel_price_sync_state TO service_role;
    GRANT ALL ON TABLE public.tenant_diesel_map_preferences TO service_role;
  END IF;
END
$$;
