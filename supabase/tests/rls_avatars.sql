-- Own-folder isolation for the private avatars bucket and profile settings columns.
--
-- Apply the auth stub, user-access migrations, storage stub, and
-- 20261219020000_account_settings_profile.sql first. This script rolls back.

BEGIN;

SET LOCAL search_path TO public, auth, storage;

CREATE FUNCTION public._dashve_test_expect(label text, actual bigint, expected bigint)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '%: expected %, got %', label, expected, actual;
  END IF;
END;
$$;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test', '{"full_name":"Platform Admin"}'::jsonb);

SELECT public._dashve_test_expect(
  'new profile defaults match account settings',
  (
    SELECT count(*)
    FROM public.user_profiles
    WHERE id = '00000000-0000-4000-8000-0000000000a1'
      AND country = 'United States'
      AND language = 'en'
      AND hide_left_nav = false
      AND email_notifications = true
      AND settlement_alerts = true
      AND compliance_reminders = true
      AND maintenance_reminders = false
      AND avatar_path IS NULL
  ),
  1
);

SELECT public._dashve_test_expect(
  'avatars bucket is private and limited to 5 MB images',
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id = 'avatars'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
  ),
  1
);

SELECT public._dashve_test_expect(
  'avatars storage policies exist',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'avatars_storage_%'),
  4
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.user_profiles
SET
  full_name = 'Owner A Updated',
  phone = '+1 (904) 555-0100',
  address = '2249 Caynor Circle',
  location = 'Jacksonville, FL',
  country = 'United States',
  language = 'pt',
  hide_left_nav = true,
  email_notifications = false,
  settlement_alerts = true,
  compliance_reminders = true,
  maintenance_reminders = true,
  avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar.jpg'
WHERE id = auth.uid();

SELECT public._dashve_test_expect(
  'owner can save their own profile and preferences',
  (
    SELECT count(*)
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND full_name = 'Owner A Updated'
      AND phone = '+1 (904) 555-0100'
      AND address = '2249 Caynor Circle'
      AND location = 'Jacksonville, FL'
      AND country = 'United States'
      AND language = 'pt'
      AND hide_left_nav = true
      AND maintenance_reminders = true
      AND avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar.jpg'
  ),
  1
);

SELECT public._dashve_test_expect(
  'authenticated can update name, phone, address, location, country, and avatar',
  (
    SELECT count(DISTINCT column_name)
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND grantee = 'authenticated'
      AND privilege_type = 'UPDATE'
      AND column_name IN ('full_name', 'phone', 'address', 'location', 'country', 'avatar_path')
  ),
  6
);

DO $bad_language$
BEGIN
  UPDATE public.user_profiles SET language = 'fr' WHERE id = auth.uid();
  RAISE EXCEPTION 'unsupported language unexpectedly saved';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_language$;

DO $foreign_path$
BEGIN
  UPDATE public.user_profiles
  SET avatar_path = '00000000-0000-4000-8000-0000000000a5/avatar.png'
  WHERE id = auth.uid();
  RAISE EXCEPTION 'foreign avatar path unexpectedly saved';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$foreign_path$;

DO $traversal$
BEGIN
  UPDATE public.user_profiles
  SET avatar_path = '00000000-0000-4000-8000-0000000000a1/../avatar.jpg'
  WHERE id = auth.uid();
  RAISE EXCEPTION 'traversal avatar path unexpectedly saved';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$traversal$;

SELECT set_config('storage.operation', 'storage.object.sign', true);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES ('avatars', '00000000-0000-4000-8000-0000000000a1/avatar.jpg', auth.uid()::text);

SELECT public._dashve_test_expect(
  'owner can sign their own avatar',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a1/avatar.jpg'),
  1
);

DO $other_folder$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('avatars', '00000000-0000-4000-8000-0000000000a5/avatar.png', auth.uid()::text);
  RAISE EXCEPTION 'insert into another avatar folder unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$other_folder$;

DO $wrong_name$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('avatars', '00000000-0000-4000-8000-0000000000a1/secret.pdf', auth.uid()::text);
  RAISE EXCEPTION 'non-avatar object unexpectedly stored';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$wrong_name$;

SELECT set_config('storage.operation', '', true);
SELECT public._dashve_test_expect(
  'owner can select their avatar during upsert',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a1/avatar.jpg'),
  1
);

UPDATE storage.objects
SET owner_id = auth.uid()::text
WHERE bucket_id = 'avatars'
  AND name = '00000000-0000-4000-8000-0000000000a1/avatar.jpg';

SELECT public._dashve_test_expect(
  'owner can update their avatar for upsert',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a1/avatar.jpg' AND owner_id = auth.uid()::text),
  1
);

WITH removed AS (
  DELETE FROM storage.objects
  WHERE bucket_id = 'avatars'
    AND name = '00000000-0000-4000-8000-0000000000a1/avatar.jpg'
  RETURNING 1
)
SELECT public._dashve_test_expect('owner can delete their avatar before replacing it', (SELECT count(*) FROM removed), 1);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES ('avatars', '00000000-0000-4000-8000-0000000000a1/avatar.png', auth.uid()::text);

SELECT public._dashve_test_expect(
  'owner can insert a replacement avatar',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a1/avatar.png'),
  1
);

SELECT public._dashve_test_expect(
  'avatars select policy is not limited to signed urls',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'avatars_storage_select'
      AND qual NOT LIKE '%allow_any_operation%'
      AND qual LIKE '%foldername%'
  ),
  1
);

SELECT public._dashve_test_expect(
  'avatars bucket stays private',
  (SELECT count(*) FROM storage.buckets WHERE id = 'avatars' AND public = false),
  1
);

SELECT set_config('storage.operation', 'storage.object.sign', true);
RESET ROLE;

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'platform admin cannot sign another user avatar',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars'),
  0
);

DO $admin_insert$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('avatars', '00000000-0000-4000-8000-0000000000a1/avatar.jpg', auth.uid()::text);
  RAISE EXCEPTION 'platform admin wrote another user avatar';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$admin_insert$;

ROLLBACK;
