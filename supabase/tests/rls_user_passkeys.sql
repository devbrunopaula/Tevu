-- Tenant isolation for public.user_passkeys and public.webauthn_challenges.
-- Apply the auth stub, tenant migration, user access, and
-- 20261224120000_create_user_passkeys.sql first. Rolls back.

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
  'passkeys rls is forced',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'user_passkeys'
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  1
);

SELECT public._dashve_test_expect(
  'challenges rls is forced',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'webauthn_challenges'
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  1
);

SELECT public._dashve_test_expect(
  'passkey policies are select and delete for the owner',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_passkeys'
      AND policyname IN ('user_passkeys_select_own', 'user_passkeys_delete_own')
      AND 'authenticated' = ANY (roles)
      AND (qual LIKE '%auth.uid()%' OR qual LIKE '%uid()%')
      AND qual LIKE '%has_tenant_role%'
  ),
  2
);

SELECT public._dashve_test_expect(
  'passkeys have no insert or update policy',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_passkeys'
      AND cmd IN ('INSERT', 'UPDATE', 'ALL')
  ),
  0
);

SELECT public._dashve_test_expect(
  'challenges have no policies',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'webauthn_challenges'),
  0
);

SELECT public._dashve_test_expect(
  'passkey columns match the credential record',
  (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_passkeys'
      AND column_name IN (
        'id', 'user_id', 'tenant_id', 'credential_id', 'public_key', 'counter',
        'transports', 'device_type', 'backed_up', 'friendly_name', 'created_at', 'last_used_at'
      )
  ),
  12
);

SELECT public._dashve_test_expect(
  'challenge columns match the server secret',
  (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'webauthn_challenges'
      AND column_name IN ('id', 'challenge', 'user_id', 'flow', 'expires_at', 'created_at')
  ),
  6
);

SELECT public._dashve_test_expect(
  'user_id and tenant_id are indexed',
  (
    SELECT count(*)
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'user_passkeys'
      AND indexname IN ('user_passkeys_user_id_idx', 'user_passkeys_tenant_id_idx')
  ),
  2
);

SELECT public._dashve_test_expect(
  'authenticated can select and delete passkeys only',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_passkeys'
      AND grantee = 'authenticated'
      AND privilege_type IN ('SELECT', 'DELETE')
  ),
  2
);

SELECT public._dashve_test_expect(
  'authenticated cannot insert or update passkeys',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_passkeys'
      AND grantee = 'authenticated'
      AND privilege_type IN ('INSERT', 'UPDATE', 'TRUNCATE')
  ),
  0
);

SELECT public._dashve_test_expect(
  'anon has no passkey privileges',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_passkeys'
      AND grantee = 'anon'
  ),
  0
);

SELECT public._dashve_test_expect(
  'anon has no challenge privileges',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'webauthn_challenges'
      AND grantee = 'anon'
  ),
  0
);

SELECT public._dashve_test_expect(
  'authenticated has no challenge privileges',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'webauthn_challenges'
      AND grantee = 'authenticated'
  ),
  0
);

DO $missing_user$
BEGIN
  INSERT INTO public.user_passkeys (user_id, tenant_id, credential_id, public_key, friendly_name)
  VALUES ('00000000-0000-4000-8000-0000000000ff', '00000000-0000-4000-8000-0000000000b1', 'missing-user', 'pk', 'Passkey');
  RAISE EXCEPTION 'passkey without a user was stored';
EXCEPTION
  WHEN foreign_key_violation THEN
    NULL;
END
$missing_user$;

DO $bad_flow$
BEGIN
  INSERT INTO public.webauthn_challenges (challenge, flow, expires_at)
  VALUES ('not-a-flow', 'login', now() + interval '5 minutes');
  RAISE EXCEPTION 'challenge accepted a bad flow';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_flow$;

INSERT INTO public.user_passkeys (tenant_id, user_id, credential_id, public_key, counter, transports, device_type, backed_up, friendly_name) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver-a-key', 'driver-public-key', 0, ARRAY['internal'], 'multiDevice', true, 'iPhone — Face ID'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'owner-a-key', 'owner-public-key', 4, NULL, 'singleDevice', false, 'Mac — Touch ID'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'owner-b-key', 'owner-b-public-key', 1, NULL, 'multiDevice', true, 'Windows — Passkey'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a2', 'driver-wrong-tenant', 'driver-other-key', 0, NULL, NULL, false, 'Passkey');

INSERT INTO public.webauthn_challenges (challenge, user_id, flow, expires_at)
VALUES ('challenge-register', '00000000-0000-4000-8000-0000000000a2', 'register', now() + interval '5 minutes');

DO $duplicate$
BEGIN
  INSERT INTO public.user_passkeys (tenant_id, user_id, credential_id, public_key, friendly_name)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver-a-key', 'again', 'Passkey');
  RAISE EXCEPTION 'duplicate credential id was stored';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$duplicate$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver sees only their tenant passkey', (SELECT count(*) FROM public.user_passkeys), 1);
SELECT public._dashve_test_expect('driver sees their credential', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'driver-a-key'), 1);
SELECT public._dashve_test_expect('driver cannot see the owner credential', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'owner-a-key'), 0);
SELECT public._dashve_test_expect('driver cannot see tenant B', (SELECT count(*) FROM public.user_passkeys WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);

DO $insert_other$
BEGIN
  INSERT INTO public.user_passkeys (tenant_id, user_id, credential_id, public_key, friendly_name)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'stolen', 'pk', 'Passkey');
  RAISE EXCEPTION 'driver inserted a passkey for the owner';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$insert_other$;

DO $update_counter$
BEGIN
  UPDATE public.user_passkeys SET counter = 99 WHERE credential_id = 'driver-a-key';
  RAISE EXCEPTION 'driver updated a passkey counter';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$update_counter$;

DELETE FROM public.user_passkeys WHERE credential_id = 'owner-a-key';
DELETE FROM public.user_passkeys WHERE credential_id = 'driver-wrong-tenant';

DO $read_challenges$
BEGIN
  PERFORM count(*) FROM public.webauthn_challenges;
  RAISE EXCEPTION 'authenticated read challenges';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$read_challenges$;

DELETE FROM public.user_passkeys WHERE credential_id = 'driver-a-key';

RESET ROLE;

SELECT public._dashve_test_expect('driver deleted their own passkey', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'driver-a-key'), 0);
SELECT public._dashve_test_expect('owner passkey stayed', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'owner-a-key' AND counter = 4), 1);
SELECT public._dashve_test_expect('cross-tenant passkey stayed', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'driver-wrong-tenant'), 1);
SELECT public._dashve_test_expect('tenant B passkey stayed', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'owner-b-key'), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees only tenant B', (SELECT count(*) FROM public.user_passkeys), 1);
SELECT public._dashve_test_expect('owner B cannot see the driver row in tenant B', (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'driver-wrong-tenant'), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin without a membership sees no passkeys', (SELECT count(*) FROM public.user_passkeys), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;

DO $anon_passkeys$
BEGIN
  PERFORM count(*) FROM public.user_passkeys;
  RAISE EXCEPTION 'anon read passkeys';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_passkeys$;

DO $anon_challenges$
BEGIN
  PERFORM count(*) FROM public.webauthn_challenges;
  RAISE EXCEPTION 'anon read challenges';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_challenges$;

RESET ROLE;

SET LOCAL ROLE service_role;

SELECT public._dashve_test_expect('service role reads challenges', (SELECT count(*) FROM public.webauthn_challenges WHERE challenge = 'challenge-register'), 1);

UPDATE public.user_passkeys
SET counter = 5, last_used_at = now()
WHERE credential_id = 'owner-a-key';

RESET ROLE;

SELECT public._dashve_test_expect(
  'service role advanced the counter',
  (SELECT count(*) FROM public.user_passkeys WHERE credential_id = 'owner-a-key' AND counter = 5 AND last_used_at IS NOT NULL),
  1
);

ROLLBACK;
