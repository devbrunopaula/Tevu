ALTER TABLE public.tenant_truck_setup
  ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'America/New_York';

ALTER TABLE public.tenant_truck_setup
  DROP CONSTRAINT IF EXISTS tenant_truck_setup_timezone_check;

ALTER TABLE public.tenant_truck_setup
  ADD CONSTRAINT tenant_truck_setup_timezone_check
  CHECK (
    timezone IS NULL
    OR (
      length(trim(timezone)) > 0
      AND length(timezone) <= 64
    )
  );

COMMENT ON COLUMN public.tenant_truck_setup.timezone IS
  'IANA timezone for carrier period boundaries on the dashboard (default America/New_York).';

UPDATE public.tenant_truck_setup
SET timezone = COALESCE(timezone, 'America/New_York')
WHERE timezone IS NULL;