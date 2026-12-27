-- Tenant isolation for public.push_subscriptions.
-- Apply the auth stub, tenant migration, user access, and
-- 20261222120000_create_push_subscriptions.sql first. Rolls back.

BEGIN;

SET LOCAL search_path TO public, auth;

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
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test', '{"full_name":"Platform Admin"}'::jsonb);

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'push subscriptions rls is forced',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'push_subscriptions'
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  1
);

SELECT public._dashve_test_expect(
  'push subscription policies cover select insert update delete',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND policyname IN (
        'push_subscriptions_select_own',
        'push_subscriptions_insert_own',
        'push_subscriptions_update_own',
        'push_subscriptions_delete_own'
      )
  ),
  4
);

SELECT public._dashve_test_expect(
  'authenticated can select insert update and delete their push subscriptions',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'push_subscriptions'
      AND grantee = 'authenticated'
      AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
  ),
  4
);

SELECT public._dashve_test_expect(
  'anon has no push subscription privileges',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'push_subscriptions'
      AND grantee = 'anon'
  ),
  0
);

SELECT public._dashve_test_expect(
  'tenant_id is indexed for cascade deletes',
  (
    SELECT count(*)
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND indexname = 'push_subscriptions_tenant_id_idx'
  ),
  1
);

INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth, user_agent) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'https://push.example.test/driver-a', 'driver-p256dh', 'driver-auth', 'Tevu iPhone'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'https://push.example.test/owner-a', 'owner-p256dh', 'owner-auth', NULL),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'https://push.example.test/owner-b', 'owner-b-p256dh', 'owner-b-auth', NULL);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver sees only their subscription', (SELECT count(*) FROM public.push_subscriptions), 1);
SELECT public._dashve_test_expect('driver sees their endpoint', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/driver-a'), 1);
SELECT public._dashve_test_expect('driver cannot see the owner endpoint', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/owner-a'), 0);
SELECT public._dashve_test_expect('driver cannot see tenant B', (SELECT count(*) FROM public.push_subscriptions WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);

UPDATE public.push_subscriptions
SET auth = 'driver-auth-rotated'
WHERE endpoint = 'https://push.example.test/driver-a';

UPDATE public.push_subscriptions
SET auth = 'stolen'
WHERE endpoint = 'https://push.example.test/owner-a';

DO $other_user$
BEGIN
  INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'https://push.example.test/stolen', 'x', 'y');
  RAISE EXCEPTION 'driver inserted a subscription for the owner';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$other_user$;

DO $other_tenant$
BEGIN
  INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
  VALUES ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a2', 'https://push.example.test/driver-b', 'x', 'y');
  RAISE EXCEPTION 'driver inserted a subscription into tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$other_tenant$;

INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'https://push.example.test/driver-a-phone', 'phone-p256dh', 'phone-auth');

DO $duplicate$
BEGIN
  INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'https://push.example.test/driver-a', 'again', 'again');
  RAISE EXCEPTION 'duplicate endpoint was stored';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$duplicate$;

DO $retarget$
BEGIN
  UPDATE public.push_subscriptions
  SET user_id = '00000000-0000-4000-8000-0000000000a1'
  WHERE endpoint = 'https://push.example.test/driver-a';
  RAISE EXCEPTION 'driver reassigned a subscription';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$retarget$;

DO $tenant_move$
BEGIN
  UPDATE public.push_subscriptions
  SET tenant_id = '00000000-0000-4000-8000-0000000000b2'
  WHERE endpoint = 'https://push.example.test/driver-a';
  RAISE EXCEPTION 'driver moved a subscription to tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$tenant_move$;

DELETE FROM public.push_subscriptions
WHERE endpoint = 'https://push.example.test/owner-a';

RESET ROLE;

SELECT public._dashve_test_expect(
  'driver key rotation persisted',
  (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/driver-a' AND auth = 'driver-auth-rotated' AND user_id = '00000000-0000-4000-8000-0000000000a2'),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DELETE FROM public.push_subscriptions
WHERE endpoint = 'https://push.example.test/driver-a';

RESET ROLE;

SELECT public._dashve_test_expect('rotated endpoint was deleted by its owner', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/driver-a' AND auth = 'driver-auth-rotated'), 0);
SELECT public._dashve_test_expect('driver deleted their first endpoint', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/driver-a'), 0);
SELECT public._dashve_test_expect('driver kept the second device', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/driver-a-phone' AND user_id = '00000000-0000-4000-8000-0000000000a2'), 1);
SELECT public._dashve_test_expect('owner endpoint was not deleted or rewritten', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/owner-a' AND auth = 'owner-auth' AND user_id = '00000000-0000-4000-8000-0000000000a1'), 1);
SELECT public._dashve_test_expect('tenant B endpoint stayed', (SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/owner-b'), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees only tenant B', (SELECT count(*) FROM public.push_subscriptions), 1);
SELECT public._dashve_test_expect('owner B cannot see tenant A', (SELECT count(*) FROM public.push_subscriptions WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin without a membership sees no push keys', (SELECT count(*) FROM public.push_subscriptions), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;

DO $anon$
BEGIN
  PERFORM count(*) FROM public.push_subscriptions;
  RAISE EXCEPTION 'anon read push subscriptions';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

ROLLBACK;
