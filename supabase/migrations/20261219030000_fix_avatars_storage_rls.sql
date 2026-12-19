-- Avatar uploads use storage upsert, which returns the new row.
-- Postgres applies SELECT policies to that RETURNING row. The first avatars
-- SELECT policy only allowed signed-URL operations, so a normal upload failed
-- with "new row violates row-level security policy".
--
-- This replaces that SELECT policy. An authenticated user can read objects in
-- the private avatars bucket only under their own auth.uid() folder. The
-- bucket stays private. Insert, update, and delete already allow that same
-- folder for avatar.jpg, avatar.jpeg, avatar.png, and avatar.webp, which is
-- what upsert needs.
--
-- Skipped when the storage schema is absent.

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping avatars select policy fix';
    RETURN;
  END IF;

  UPDATE storage.buckets
  SET public = false
  WHERE id = 'avatars';

  DROP POLICY IF EXISTS avatars_storage_select ON storage.objects;

  CREATE POLICY avatars_storage_select
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
      bucket_id = 'avatars'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
END
$storage$;
