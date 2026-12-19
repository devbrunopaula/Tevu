-- Single active session: newest sign-in wins, and Tenant A cannot read or
-- change Tenant B's row. Apply the auth stub, tenant migration, user access,
-- and 20261225120000_create_user_active_sessions.sql first. Rolls back.

BEGIN;

SET LOCAL search_path TO public, auth;

CREATE TABLE auth.sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON TABLE auth.sessions TO service_role;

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
  'active sessions rls is forced',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'user_active_sessions'
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  1
);

SELECT public._dashve_test_expect(
  'active sessions have a select policy and no write policy',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_active_sessions'
      AND policyname = 'user_active_sessions_select_own'
      AND cmd = 'SELECT'
      AND 'authenticated' = ANY (roles)
      AND (qual LIKE '%auth.uid()%' OR qual LIKE '%uid()%')
      AND qual LIKE '%has_tenant_role%'
  ),
  1
);

SELECT public._dashve_test_expect(
  'active sessions have no insert or update policy',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_active_sessions'
      AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ),
  0
);

SELECT public._dashve_test_expect(
  'authenticated can select active sessions and nothing else',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_active_sessions'
      AND grantee = 'authenticated'
      AND privilege_type = 'SELECT'
  ),
  1
);

SELECT public._dashve_test_expect(
  'authenticated cannot write active sessions',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_active_sessions'
      AND grantee = 'authenticated'
      AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ),
  0
);

SELECT public._dashve_test_expect(
  'anon has no active session privileges',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'user_active_sessions'
      AND grantee = 'anon'
  ),
  0
);

SELECT public._dashve_test_expect(
  'authenticated cannot execute rotation',
  (
    SELECT count(*)
    FROM information_schema.routine_privileges
    WHERE routine_schema = 'public'
      AND routine_name = 'rotate_active_session'
      AND grantee = 'authenticated'
  ),
  0
);

-- Device A signs in with a password. Device B then signs in with a passkey.
-- Only B's nonce remains. A's later stamp cannot take it back.
INSERT INTO auth.sessions (id, user_id, created_at) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1', now() - interval '2 minutes');

SELECT set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
SET LOCAL ROLE service_role;

SELECT public._dashve_test_expect(
  'password sign-in on device A stamps a nonce',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000c1',
      repeat('a', 43),
      '00000000-0000-4000-8000-0000000000b1'
    )
    WHERE did_rotate
      AND active_nonce = repeat('a', 43)
  ),
  1
);

INSERT INTO auth.sessions (id, user_id, created_at) VALUES
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a1', now() - interval '1 minute');

-- The newer passkey session is the one that may rotate. Claim it.
SELECT public._dashve_test_expect(
  'passkey sign-in on device B replaces device A',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000c2',
      repeat('b', 43),
      '00000000-0000-4000-8000-0000000000b1'
    )
    WHERE did_rotate
      AND active_nonce = repeat('b', 43)
  ),
  1
);

SELECT public._dashve_test_expect(
  'device A cannot stamp over the passkey session',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000c1',
      repeat('c', 43),
      '00000000-0000-4000-8000-0000000000b1'
    )
  ),
  0
);

SELECT public._dashve_test_expect(
  'the stored nonce is still device B',
  (SELECT count(*) FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a1' AND session_nonce = repeat('b', 43)),
  1
);

SELECT public._dashve_test_expect(
  'stamping the same passkey session keeps the nonce',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000c2',
      repeat('d', 43),
      '00000000-0000-4000-8000-0000000000b1'
    )
    WHERE NOT did_rotate
      AND active_nonce = repeat('b', 43)
  ),
  1
);

-- The other direction: passkey first, then password.
INSERT INTO auth.sessions (id, user_id, created_at) VALUES
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a4', now() - interval '2 minutes');

SELECT public._dashve_test_expect(
  'passkey sign-in on device A stamps tenant B',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a4',
      '00000000-0000-4000-8000-0000000000c3',
      repeat('e', 43),
      '00000000-0000-4000-8000-0000000000b2'
    )
    WHERE did_rotate
  ),
  1
);

INSERT INTO auth.sessions (id, user_id, created_at) VALUES
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000a4', now());

SELECT public._dashve_test_expect(
  'password sign-in on device B replaces the passkey session',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a4',
      '00000000-0000-4000-8000-0000000000c4',
      repeat('f', 43),
      '00000000-0000-4000-8000-0000000000b2'
    )
    WHERE did_rotate
      AND active_nonce = repeat('f', 43)
  ),
  1
);

SELECT public._dashve_test_expect(
  'the older passkey session stays rejected',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a4',
      '00000000-0000-4000-8000-0000000000c3',
      repeat('g', 43),
      '00000000-0000-4000-8000-0000000000b2'
    )
  ),
  0
);

INSERT INTO auth.sessions (id, user_id, created_at) VALUES
  ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000a2', now()),
  ('00000000-0000-4000-8000-0000000000c6', '00000000-0000-4000-8000-0000000000a5', now());

SELECT public._dashve_test_expect(
  'driver sign-in stamps their own tenant',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a2',
      '00000000-0000-4000-8000-0000000000c5',
      repeat('h', 43),
      '00000000-0000-4000-8000-0000000000b1'
    )
    WHERE did_rotate
  ),
  1
);

SELECT public._dashve_test_expect(
  'platform admin sign-in can omit a tenant',
  (
    SELECT count(*)
    FROM public.rotate_active_session(
      '00000000-0000-4000-8000-0000000000a5',
      '00000000-0000-4000-8000-0000000000c6',
      repeat('i', 43),
      NULL
    )
    WHERE did_rotate
  ),
  1
);

DO $wrong_tenant$
BEGIN
  PERFORM *
  FROM public.rotate_active_session(
    '00000000-0000-4000-8000-0000000000a2',
    '00000000-0000-4000-8000-0000000000c5',
    repeat('j', 43),
    '00000000-0000-4000-8000-0000000000b2'
  );
  RAISE EXCEPTION 'driver stamped a tenant they do not belong to';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$wrong_tenant$;

RESET ROLE;

DO $authenticated_rotate$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM *
  FROM public.rotate_active_session(
    '00000000-0000-4000-8000-0000000000a4',
    '00000000-0000-4000-8000-0000000000c4',
    repeat('k', 43),
    '00000000-0000-4000-8000-0000000000b2'
  );
  RAISE EXCEPTION 'authenticated rotated a session';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$authenticated_rotate$;

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A sees only their session', (SELECT count(*) FROM public.user_active_sessions), 1);
SELECT public._dashve_test_expect('owner A sees their nonce', (SELECT count(*) FROM public.user_active_sessions WHERE session_nonce = repeat('b', 43)), 1);
SELECT public._dashve_test_expect('owner A cannot see tenant B', (SELECT count(*) FROM public.user_active_sessions WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._dashve_test_expect('owner A cannot see the driver session', (SELECT count(*) FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);

DO $update_other$
BEGIN
  UPDATE public.user_active_sessions
  SET session_nonce = repeat('z', 43)
  WHERE user_id = '00000000-0000-4000-8000-0000000000a4';
  RAISE EXCEPTION 'owner A updated tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$update_other$;

DO $update_own$
BEGIN
  UPDATE public.user_active_sessions
  SET session_nonce = repeat('z', 43)
  WHERE user_id = '00000000-0000-4000-8000-0000000000a1';
  RAISE EXCEPTION 'owner A rewrote their own nonce';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$update_own$;

DO $delete_other$
BEGIN
  DELETE FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a4';
  RAISE EXCEPTION 'owner A deleted tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$delete_other$;

DO $insert_other$
BEGIN
  INSERT INTO public.user_active_sessions (user_id, tenant_id, session_nonce, auth_session_id)
  VALUES ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000b2', repeat('m', 43), '00000000-0000-4000-8000-0000000000c4');
  RAISE EXCEPTION 'owner A inserted a session';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$insert_other$;

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees only tenant B', (SELECT count(*) FROM public.user_active_sessions), 1);
SELECT public._dashve_test_expect('owner B sees the password nonce', (SELECT count(*) FROM public.user_active_sessions WHERE session_nonce = repeat('f', 43)), 1);
SELECT public._dashve_test_expect('owner B cannot see tenant A', (SELECT count(*) FROM public.user_active_sessions WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin sees their tenantless session', (SELECT count(*) FROM public.user_active_sessions WHERE session_nonce = repeat('i', 43)), 1);
SELECT public._dashve_test_expect('platform admin cannot see tenant rows', (SELECT count(*) FROM public.user_active_sessions WHERE tenant_id IS NOT NULL), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;

DO $anon_read$
BEGIN
  PERFORM count(*) FROM public.user_active_sessions;
  RAISE EXCEPTION 'anon read active sessions';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_read$;

RESET ROLE;

SELECT public._dashve_test_expect('tenant B nonce stayed', (SELECT count(*) FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a4' AND session_nonce = repeat('f', 43)), 1);
SELECT public._dashve_test_expect('tenant A nonce stayed', (SELECT count(*) FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a1' AND session_nonce = repeat('b', 43)), 1);
SELECT public._dashve_test_expect('driver nonce stayed', (SELECT count(*) FROM public.user_active_sessions WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND session_nonce = repeat('h', 43)), 1);

ROLLBACK;
