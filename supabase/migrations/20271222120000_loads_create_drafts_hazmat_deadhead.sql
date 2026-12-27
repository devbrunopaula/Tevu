-- Create Load drafts, hazmat flag, and deadhead miles.
--
-- Idempotent. Existing tenant RLS stays forced: new columns are covered by
-- the row policies already on public.loads. This migration does not add a
-- policy that can see another tenant.
--
-- status may be 'draft' for unfinished Create Load forms. Drafts stay off
-- Billing, Reports, and dispatch KPI queries in the app. hazmat defaults
-- false. deadhead_miles is nullable and non-negative.

ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS hazmat boolean;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS deadhead_miles numeric(10, 2);

UPDATE public.loads
SET hazmat = false
WHERE hazmat IS NULL;

ALTER TABLE public.loads ALTER COLUMN hazmat SET DEFAULT false;

DO $hazmat_not_null$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'loads'
      AND column_name = 'hazmat'
      AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.loads ALTER COLUMN hazmat SET NOT NULL;
  END IF;
END
$hazmat_not_null$;

DO $create_load_checks$
DECLARE
  status_con text;
BEGIN
  SELECT constraint_name
  INTO status_con
  FROM information_schema.check_constraints
  WHERE constraint_schema = 'public'
    AND constraint_name = 'loads_status_check';

  IF status_con IS NULL THEN
    SELECT c.conname
    INTO status_con
    FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_class AS t ON t.oid = c.conrelid
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'loads'
      AND c.contype = 'c'
      AND pg_catalog.pg_get_constraintdef(c.oid) ~ 'status'
      AND pg_catalog.pg_get_constraintdef(c.oid) ~ 'booked'
    LIMIT 1;
  END IF;

  IF status_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.loads DROP CONSTRAINT %I', status_con);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_status_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_status_check
      CHECK (status IN ('draft', 'booked', 'picked_up', 'in_route', 'delivered', 'settled'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_deadhead_miles_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_deadhead_miles_check
      CHECK (deadhead_miles IS NULL OR deadhead_miles >= 0);
  END IF;
END
$create_load_checks$;

COMMENT ON COLUMN public.loads.hazmat IS
  'True when the freight is hazardous material. Default false. Shown as a HAZMAT badge on load views.';

COMMENT ON COLUMN public.loads.deadhead_miles IS
  'Unloaded miles on the load, in miles. Null when not entered. Does not replace loaded_miles.';

CREATE INDEX IF NOT EXISTS loads_tenant_status_idx ON public.loads (tenant_id, status);

CREATE INDEX IF NOT EXISTS loads_tenant_drafts_updated_idx
  ON public.loads (tenant_id, updated_at DESC)
  WHERE status = 'draft';

ALTER TABLE public.loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loads FORCE ROW LEVEL SECURITY;
