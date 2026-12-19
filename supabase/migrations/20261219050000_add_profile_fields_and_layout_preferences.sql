-- Profile identity fields and persisted Vristo layout preferences.
--
-- This file matches the migration already applied to Tevu Dev. It is
-- idempotent: columns, checks, the city backfill, and the column grant can
-- run more than once without changing a row that is already filled in.
--
-- Existing owner-only RLS (user_profiles_update_own) still requires
-- id = auth.uid(). This migration only adds columns and an UPDATE grant.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS zip_code text,
  ADD COLUMN IF NOT EXISTS company_name text,
  ADD COLUMN IF NOT EXISTS unit_number text,
  ADD COLUMN IF NOT EXISTS trailer_number text,
  ADD COLUMN IF NOT EXISTS navigation_position text NOT NULL DEFAULT 'vertical',
  ADD COLUMN IF NOT EXISTS layout_style text NOT NULL DEFAULT 'full',
  ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'ltr',
  ADD COLUMN IF NOT EXISTS navbar_type text NOT NULL DEFAULT 'navbar-sticky',
  ADD COLUMN IF NOT EXISTS router_transition text NOT NULL DEFAULT 'animate__fadeIn';

UPDATE public.user_profiles
SET city = location
WHERE city IS NULL
  AND location IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_navigation_position_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_navigation_position_check
      CHECK (navigation_position IN ('vertical', 'horizontal', 'collapsible-vertical'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_layout_style_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_layout_style_check
      CHECK (layout_style IN ('full', 'boxed-layout'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_direction_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_direction_check
      CHECK (direction IN ('ltr', 'rtl'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_navbar_type_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_navbar_type_check
      CHECK (navbar_type IN ('navbar-sticky', 'navbar-floating', 'navbar-static'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_router_transition_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_router_transition_check
      CHECK (router_transition IN (
        '',
        'animate__fadeIn',
        'animate__fadeInDown',
        'animate__fadeInUp',
        'animate__fadeInLeft',
        'animate__fadeInRight',
        'animate__slideInDown',
        'animate__slideInLeft',
        'animate__slideInRight',
        'animate__zoomIn'
      ));
  END IF;
END
$$;

ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_theme_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_theme_check
  CHECK (theme IS NULL OR theme IN ('light', 'dark', 'system'));

COMMENT ON COLUMN public.user_profiles.display_name IS
  'Name shown on the profile card. Falls back to full_name when empty.';

COMMENT ON COLUMN public.user_profiles.city IS
  'City shown on the profile. Kept in sync with location for older readers.';

COMMENT ON COLUMN public.user_profiles.zip_code IS
  'Postal code shown on the profile. Optional.';

COMMENT ON COLUMN public.user_profiles.company_name IS
  'Company name shown on the profile. Optional.';

COMMENT ON COLUMN public.user_profiles.unit_number IS
  'Power unit number shown on the profile. Optional.';

COMMENT ON COLUMN public.user_profiles.trailer_number IS
  'Trailer number shown on the profile. Optional.';

COMMENT ON COLUMN public.user_profiles.navigation_position IS
  'Vristo menu placement: vertical, horizontal, or collapsible-vertical.';

COMMENT ON COLUMN public.user_profiles.layout_style IS
  'Vristo content width: full or boxed-layout.';

COMMENT ON COLUMN public.user_profiles.direction IS
  'Reading direction: ltr or rtl.';

COMMENT ON COLUMN public.user_profiles.navbar_type IS
  'Vristo top bar: navbar-sticky, navbar-floating, or navbar-static.';

COMMENT ON COLUMN public.user_profiles.router_transition IS
  'Animate.css route transition class, or an empty string for none.';

GRANT UPDATE (
  display_name,
  city,
  zip_code,
  company_name,
  unit_number,
  trailer_number,
  navigation_position,
  layout_style,
  direction,
  navbar_type,
  router_transition
) ON TABLE public.user_profiles TO authenticated;
