-- Tenant isolation and self-promotion checks.
--
-- Apply supabase/tests/bootstrap_auth_stub.sql and both migrations first.
-- The script inserts fixtures, asserts Tenant A cannot read or write Tenant B,
-- asserts a regular user cannot set is_platform_super_admin, then rolls back.
-- Run it only against a disposable database.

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

CREATE FUNCTION public._dashve_test_expect_text(label text, actual text, expected text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '%: expected "%", got "%"', label, expected, actual;
  END IF;
END;
$$;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test', '{"full_name":"Dispatcher A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test', '{"full_name":"Platform Admin"}'::jsonb);

SELECT public._dashve_test_expect(
  'signup trigger creates owner A as a non-admin',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a1' AND email = 'owner-a@dashve.test' AND full_name = 'Owner A' AND is_platform_super_admin = false),
  1
);

SELECT public._dashve_test_expect(
  'signup trigger creates every profile with the admin flag false',
  (SELECT count(*) FROM public.user_profiles WHERE is_platform_super_admin = false),
  5
);

SELECT public._dashve_test_expect(
  'new profiles leave theme unset',
  (SELECT count(*) FROM public.user_profiles WHERE theme IS NULL),
  5
);

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'user_profiles forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'user_profiles' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT public._dashve_test_expect(
  'tenant_memberships forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'tenant_memberships' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT public._dashve_test_expect(
  'tenants forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'tenants' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

DO $check$
BEGIN
  INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'driver');
  RAISE EXCEPTION 'duplicate membership unexpectedly succeeded';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$check$;

DO $check$
BEGIN
  INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a5', 'platform_super_admin');
  RAISE EXCEPTION 'invalid membership role unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$check$;

-- Tenant A owner.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A reads only tenant A', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('owner A cannot read tenant B', (SELECT count(*) FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._dashve_test_expect('owner A reads profiles in tenant A only', (SELECT count(*) FROM public.user_profiles), 3);
SELECT public._dashve_test_expect('owner A cannot read owner B profile', (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a4'), 0);
WITH updated AS (
  UPDATE public.tenants SET name = 'Hijacked Freight' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot rename tenants', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.user_profiles SET full_name = 'Stolen' WHERE id = '00000000-0000-4000-8000-0000000000a4' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot edit owner B profile', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.tenant_memberships SET role = 'driver' WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot update tenant B memberships', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.tenant_memberships WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot delete tenant B memberships', (SELECT count(*) FROM deleted), 0);

UPDATE public.user_profiles
SET full_name = 'Owner A Updated'
WHERE id = auth.uid();

SELECT public._dashve_test_expect(
  'owner A can update their own name and stays a non-admin',
  (SELECT count(*) FROM public.user_profiles WHERE id = auth.uid() AND full_name = 'Owner A Updated' AND is_platform_super_admin = false),
  1
);

UPDATE public.user_profiles
SET theme = 'dark'
WHERE id = auth.uid();

SELECT public._dashve_test_expect(
  'owner A can save their own theme',
  (SELECT count(*) FROM public.user_profiles WHERE id = auth.uid() AND theme = 'dark'),
  1
);

WITH updated AS (
  UPDATE public.user_profiles SET theme = 'light' WHERE id = '00000000-0000-4000-8000-0000000000a4' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot change owner B theme', (SELECT count(*) FROM updated), 0);

DO $theme$
BEGIN
  UPDATE public.user_profiles
  SET theme = 'blue'
  WHERE id = auth.uid();
  RAISE EXCEPTION 'invalid theme unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$theme$;

DO $promote$
BEGIN
  INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
  VALUES ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a2', 'driver');
  RAISE EXCEPTION 'cross-tenant membership insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$promote$;

DO $promote$
BEGIN
  INSERT INTO public.tenants (name, slug) VALUES ('Hijack Freight', 'hijack');
  RAISE EXCEPTION 'owner insert of a tenant unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$promote$;

DO $promote$
BEGIN
  UPDATE public.tenant_memberships
  SET tenant_id = '00000000-0000-4000-8000-0000000000b2'
  WHERE user_id = auth.uid();
  RAISE EXCEPTION 'moving a membership to tenant B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('cannot move a tenant membership to another user or tenant' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'membership move failed with unexpected error: %', SQLERRM;
    END IF;
END
$promote$;

DO $promote$
BEGIN
  UPDATE public.user_profiles
  SET is_platform_super_admin = true
  WHERE id = auth.uid();
  RAISE EXCEPTION 'self-promotion unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('cannot change is_platform_super_admin' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'self-promotion failed with unexpected error: %', SQLERRM;
    END IF;
END
$promote$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'service_role')::text, true);

DO $promote$
BEGIN
  UPDATE public.user_profiles
  SET is_platform_super_admin = true
  WHERE id = '00000000-0000-4000-8000-0000000000a1';
  RAISE EXCEPTION 'spoofed service_role claim unexpectedly promoted the user';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('cannot change is_platform_super_admin' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'spoofed promotion failed with unexpected error: %', SQLERRM;
    END IF;
END
$promote$;

SELECT public._dashve_test_expect(
  'owner A admin flag is still false after promotion attempts',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a1' AND is_platform_super_admin = false),
  1
);

RESET ROLE;

SELECT public._dashve_test_expect_text(
  'tenant A name is unchanged',
  (SELECT name FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'Tenant A Freight'
);

SELECT public._dashve_test_expect_text(
  'owner B name is unchanged',
  (SELECT full_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a4'),
  'Owner B'
);

SELECT public._dashve_test_expect(
  'owner B theme stays unset',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a4' AND theme IS NULL),
  1
);

-- Driver A.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A reads only their tenant', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('driver A reads only their profile', (SELECT count(*) FROM public.user_profiles), 1);
SELECT public._dashve_test_expect('driver A cannot read the owner profile', (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a1'), 0);

UPDATE public.user_profiles
SET theme = 'system'
WHERE id = auth.uid();

SELECT public._dashve_test_expect(
  'driver A can save their own theme',
  (SELECT count(*) FROM public.user_profiles WHERE id = auth.uid() AND theme = 'system'),
  1
);

DO $driver$
BEGIN
  INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a5', 'driver');
  RAISE EXCEPTION 'driver membership insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$driver$;

RESET ROLE;

-- Dispatcher A.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher A reads profiles in tenant A', (SELECT count(*) FROM public.user_profiles), 3);
SELECT public._dashve_test_expect('dispatcher A cannot read tenant B profiles', (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a4'), 0);
SELECT public._dashve_test_expect('dispatcher A cannot read tenant B', (SELECT count(*) FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b2'), 0);

DO $dispatcher$
BEGIN
  INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
  VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a5', 'driver');
  RAISE EXCEPTION 'dispatcher membership insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$dispatcher$;

RESET ROLE;

-- Suspended membership loses tenant visibility but keeps the caller's own profile.
UPDATE public.tenant_memberships
SET status = 'suspended'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('suspended driver cannot read tenant A', (SELECT count(*) FROM public.tenants), 0);
SELECT public._dashve_test_expect('suspended driver can still read their profile', (SELECT count(*) FROM public.user_profiles WHERE id = auth.uid()), 1);

RESET ROLE;

UPDATE public.tenant_memberships
SET status = 'active'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

-- Tenant B owner.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B reads only tenant B', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('owner B cannot read tenant A', (SELECT count(*) FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._dashve_test_expect('owner B cannot read tenant A profiles', (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a1'), 0);

RESET ROLE;

-- Platform super admin.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin reads both tenants', (SELECT count(*) FROM public.tenants), 2);
SELECT public._dashve_test_expect('platform admin reads every profile', (SELECT count(*) FROM public.user_profiles), 5);

UPDATE public.tenants
SET name = 'Tenant A Renamed'
WHERE id = '00000000-0000-4000-8000-0000000000b1';

SELECT public._dashve_test_expect_text(
  'platform admin can rename a tenant',
  (SELECT name FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'Tenant A Renamed'
);

INSERT INTO public.tenants (name, slug) VALUES ('Tenant C Freight', 'tenant-c');

SELECT public._dashve_test_expect('platform admin can insert a tenant', (SELECT count(*) FROM public.tenants), 3);

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a4';

RESET ROLE;

SELECT public._dashve_test_expect(
  'platform admin can grant the admin flag',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a4' AND is_platform_super_admin = true),
  1
);

-- service_role bypasses RLS and may set the flag. Roll the change back.
SAVEPOINT service_promote;

SET LOCAL ROLE service_role;

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a2';

RESET ROLE;

SELECT public._dashve_test_expect(
  'service_role can set the admin flag',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a2' AND is_platform_super_admin = true),
  1
);

ROLLBACK TO SAVEPOINT service_promote;

SELECT public._dashve_test_expect(
  'service_role promotion was rolled back',
  (SELECT count(*) FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a2' AND is_platform_super_admin = false),
  1
);

-- anon has no table privileges.
SET LOCAL ROLE anon;

DO $anon$
BEGIN
  PERFORM 1 FROM public.tenants;
  RAISE EXCEPTION 'anon read of tenants unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

DO $anon$
BEGIN
  PERFORM 1 FROM public.user_profiles;
  RAISE EXCEPTION 'anon read of profiles unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

RESET ROLE;

-- Owner A can remove a membership in tenant A, and cannot remove tenant B.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SAVEPOINT owner_delete;

WITH deleted AS (
  DELETE FROM public.tenant_memberships WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('owner A can delete a membership in tenant A', (SELECT count(*) FROM deleted), 1);

ROLLBACK TO SAVEPOINT owner_delete;

WITH deleted AS (
  DELETE FROM public.tenant_memberships WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2' RETURNING 1
)
SELECT public._dashve_test_expect('owner A still cannot delete tenant B memberships', (SELECT count(*) FROM deleted), 0);

RESET ROLE;

SELECT public._dashve_test_expect(
  'driver A membership is still present',
  (SELECT count(*) FROM public.tenant_memberships WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  1
);

ROLLBACK;
