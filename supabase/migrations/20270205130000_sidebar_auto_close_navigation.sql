-- Auto-Close navigation position and per-user idle timeout (seconds).

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS sidebar_idle_seconds integer NOT NULL DEFAULT 60;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_navigation_position_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles DROP CONSTRAINT user_profiles_navigation_position_check;
  END IF;

  ALTER TABLE public.user_profiles
    ADD CONSTRAINT user_profiles_navigation_position_check
    CHECK (navigation_position IN ('vertical', 'horizontal', 'collapsible-vertical', 'auto-close'));

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_sidebar_idle_seconds_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_sidebar_idle_seconds_check
      CHECK (sidebar_idle_seconds >= 5 AND sidebar_idle_seconds <= 600);
  END IF;
END $$;

COMMENT ON COLUMN public.user_profiles.sidebar_idle_seconds IS
  'Idle seconds before the sidebar auto-collapses when navigation_position is auto-close.';

GRANT UPDATE (sidebar_idle_seconds) ON public.user_profiles TO authenticated;