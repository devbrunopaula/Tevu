-- Per-user appearance preference.
--
-- Adds a nullable column to public.user_profiles. Existing rows are left NULL.
-- This migration does not rewrite any row and does not touch public.tenants
-- or public.tenant_memberships.
--
-- NULL means that user has not chosen a theme. The signed-in app treats NULL
-- as light, the previous default, without writing the row. Signed-out pages
-- do not read this column; they follow the device color scheme.
--
-- Existing user_profiles row policies stay in place, so a user can update
-- only their own theme, tenant staff still cannot update another profile,
-- and platform admins keep the access they already had. The new column grant
-- is the only privilege change.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS theme text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_theme_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_theme_check
      CHECK (theme IS NULL OR theme IN ('light', 'dark', 'system'));
  END IF;
END
$$;

COMMENT ON COLUMN public.user_profiles.theme IS
  'Appearance chosen by this user: light, dark, or system. NULL until they choose. Signed-out pages ignore it and follow the device.';

GRANT UPDATE (theme) ON TABLE public.user_profiles TO authenticated;
