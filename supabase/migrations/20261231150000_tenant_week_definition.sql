-- Company week period definition on tenant_truck_setup (RLS unchanged: members read, owners update).

ALTER TABLE public.tenant_truck_setup
  ADD COLUMN IF NOT EXISTS week_start_day text DEFAULT 'monday',
  ADD COLUMN IF NOT EXISTS week_cutoff_time text DEFAULT '23:59';

ALTER TABLE public.tenant_truck_setup
  DROP CONSTRAINT IF EXISTS tenant_truck_setup_week_start_day_check;

ALTER TABLE public.tenant_truck_setup
  ADD CONSTRAINT tenant_truck_setup_week_start_day_check
  CHECK (
    week_start_day IS NULL
    OR week_start_day IN (
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday'
    )
  );

ALTER TABLE public.tenant_truck_setup
  DROP CONSTRAINT IF EXISTS tenant_truck_setup_week_cutoff_time_check;

ALTER TABLE public.tenant_truck_setup
  ADD CONSTRAINT tenant_truck_setup_week_cutoff_time_check
  CHECK (
    week_cutoff_time IS NULL
    OR week_cutoff_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  );

UPDATE public.tenant_truck_setup
SET
  week_start_day = COALESCE(week_start_day, 'monday'),
  week_cutoff_time = COALESCE(week_cutoff_time, '23:59')
WHERE week_start_day IS NULL OR week_cutoff_time IS NULL;

COMMENT ON COLUMN public.tenant_truck_setup.week_start_day IS 'Loads week starts on this calendar day (Account Settings → Company).';
COMMENT ON COLUMN public.tenant_truck_setup.week_cutoff_time IS '24h HH:MM when the configured week ends on the day before the next week start.';