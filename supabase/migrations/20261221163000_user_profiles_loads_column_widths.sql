-- Per-user loads table column widths (keyed by tenant + layout bucket inside JSON).

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS loads_column_widths jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.user_profiles.loads_column_widths IS
  'JSON map of carrier (tenant) id → layout bucket (desktop|tablet) → column id → width px for the loads dispatch table.';

GRANT UPDATE (loads_column_widths) ON TABLE public.user_profiles TO authenticated;