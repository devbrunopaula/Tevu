-- Account settings profile fields and a private avatars bucket.
--
-- The avatar belongs to the person, not a fleet. Authenticated users may
-- read and write only objects under their own auth.uid() folder. Platform
-- admins do not receive a bypass. The column check keeps avatar_path equal
-- to this row's id plus avatar.jpg, avatar.jpeg, avatar.png, or avatar.webp.
--
-- Storage statements are skipped when storage.buckets or storage.objects is
-- absent so the migration still applies on Postgres without the Storage API.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS avatar_path text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'United States',
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS hide_left_nav boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_notifications boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS settlement_alerts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS compliance_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS maintenance_reminders boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_language_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_language_check
      CHECK (language IN ('en', 'pt', 'es'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'user_profiles_avatar_path_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_avatar_path_check
      CHECK (
        avatar_path IS NULL
        OR avatar_path = id::text || '/avatar.jpg'
        OR avatar_path = id::text || '/avatar.jpeg'
        OR avatar_path = id::text || '/avatar.png'
        OR avatar_path = id::text || '/avatar.webp'
      );
  END IF;
END
$$;

COMMENT ON COLUMN public.user_profiles.avatar_path IS
  'Private avatars object path for this user: {id}/avatar.jpg, jpeg, png, or webp. Never a public URL.';

COMMENT ON COLUMN public.user_profiles.address IS
  'Street address shown on Account Settings. Optional.';

COMMENT ON COLUMN public.user_profiles.location IS
  'City or region shown on Account Settings. Optional.';

COMMENT ON COLUMN public.user_profiles.country IS
  'Country shown on Account Settings. Defaults to United States.';

COMMENT ON COLUMN public.user_profiles.language IS
  'Interface language: en, pt, or es.';

COMMENT ON COLUMN public.user_profiles.hide_left_nav IS
  'When true, the signed-in app collapses the left sidebar.';

COMMENT ON COLUMN public.user_profiles.email_notifications IS
  'Email alerts for load status and document updates.';

COMMENT ON COLUMN public.user_profiles.settlement_alerts IS
  'Notify when a new Landstar settlement is available.';

COMMENT ON COLUMN public.user_profiles.compliance_reminders IS
  'Remind before DOT and permit expirations.';

COMMENT ON COLUMN public.user_profiles.maintenance_reminders IS
  'Remind when preventive maintenance is due.';

GRANT UPDATE (
  avatar_path,
  address,
  location,
  country,
  language,
  hide_left_nav,
  email_notifications,
  settlement_alerts,
  compliance_reminders,
  maintenance_reminders
) ON TABLE public.user_profiles TO authenticated;

-- ---------------------------------------------------------------------------
-- Private avatars bucket. SELECT is limited to signed-URL operations when
-- storage.allow_any_operation exists, so the object is not a public download.
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping avatars bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'avatars',
    'avatars',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name,
        public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY avatars_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'avatars'
            AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
            AND name = (SELECT auth.uid()::text) || '/avatar.' || storage.extension(name)
            AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
            AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many']::text[])
          )
      $policy$;
    END IF;
  ELSE
    RAISE NOTICE 'storage.allow_any_operation is missing; avatars SELECT is limited to the owner folder';
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY avatars_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'avatars'
            AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
            AND name = (SELECT auth.uid()::text) || '/avatar.' || storage.extension(name)
            AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
          )
      $policy$;
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY avatars_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'avatars'
          AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          AND name = (SELECT auth.uid()::text) || '/avatar.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
          AND (
            owner_id IS NULL
            OR owner_id = (SELECT auth.uid()::text)
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_storage_update'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY avatars_storage_update
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'avatars'
          AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
        )
        WITH CHECK (
          bucket_id = 'avatars'
          AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          AND name = (SELECT auth.uid()::text) || '/avatar.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY avatars_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'avatars'
          AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          AND name = (SELECT auth.uid()::text) || '/avatar.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;
END
$storage$;
