-- Per-company week cutoff removed; weeks always end at 11:59 AM on the day before the next week start.

ALTER TABLE public.tenant_truck_setup
  DROP CONSTRAINT IF EXISTS tenant_truck_setup_week_cutoff_time_check;

ALTER TABLE public.tenant_truck_setup
  DROP COLUMN IF EXISTS week_cutoff_time;