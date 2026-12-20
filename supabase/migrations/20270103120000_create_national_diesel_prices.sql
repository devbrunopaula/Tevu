-- Weekly U.S. national on-highway diesel retail benchmark (EIA).
-- Synced by /api/cron/sync-eia-diesel; readable by any signed-in user.

CREATE TABLE IF NOT EXISTS public.national_diesel_prices (
  week_date date PRIMARY KEY,
  price_per_gallon numeric(6, 3) NOT NULL CHECK (price_per_gallon > 0),
  source text NOT NULL DEFAULT 'EIA',
  fetched_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.national_diesel_prices IS
  'Weekly U.S. EIA national on-highway diesel retail price ($/gal). Populated by cron; not tenant-scoped.';

CREATE INDEX IF NOT EXISTS national_diesel_prices_week_date_desc_idx
  ON public.national_diesel_prices (week_date DESC);

ALTER TABLE public.national_diesel_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.national_diesel_prices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS national_diesel_prices_select_authenticated ON public.national_diesel_prices;
CREATE POLICY national_diesel_prices_select_authenticated
  ON public.national_diesel_prices FOR SELECT TO authenticated
  USING (true);

REVOKE ALL ON TABLE public.national_diesel_prices FROM PUBLIC;
REVOKE ALL ON TABLE public.national_diesel_prices FROM anon;
GRANT SELECT ON TABLE public.national_diesel_prices TO authenticated;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.national_diesel_prices');
  ELSE
    GRANT ALL ON TABLE public.national_diesel_prices TO service_role;
  END IF;
END
$$;