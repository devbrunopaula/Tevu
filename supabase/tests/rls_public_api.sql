-- Company isolation for API keys, plan settings, and usage logs.
-- Apply the auth stub, tenant migrations, user access, and
-- 20270101120000_public_api_v1.sql first. This script checks company A
-- cannot read or write company B, then rolls back.

BEGIN;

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

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test');

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a', 'fleet'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b', 'enterprise');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'api tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('api_keys', 'api_key_usage_logs', 'api_plan_settings', 'api_global_settings', 'api_company_controls')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  5
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO public.api_keys (tenant_id, name, key_prefix, key_hash, scopes, rate_limit_per_minute, created_by)
VALUES (
  '00000000-0000-4000-8000-0000000000b1',
  'Accounting Sync',
  'tv_live_9f2a',
  repeat('ab', 32),
  ARRAY['loads:read']::text[],
  60,
  auth.uid()
);

SELECT public._dashve_test_expect('owner A sees their own key', (SELECT count(*) FROM public.api_keys), 1);

DO $$
BEGIN
  PERFORM key_hash FROM public.api_keys;
  RAISE EXCEPTION 'key hash was readable';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

DO $$
BEGIN
  INSERT INTO public.api_keys (tenant_id, name, key_prefix, key_hash, scopes, rate_limit_per_minute, created_by)
  VALUES (
    '00000000-0000-4000-8000-0000000000b2',
    'Other company',
    'tv_live_aaaa',
    repeat('cd', 32),
    ARRAY['loads:write']::text[],
    60,
    auth.uid()
  );
  RAISE EXCEPTION 'owner A inserted a key for company B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B cannot see company A keys', (SELECT count(*) FROM public.api_keys), 0);

DO $$
BEGIN
  UPDATE public.api_keys
  SET revoked_at = pg_catalog.now()
  WHERE key_prefix = 'tv_live_9f2a';
  IF FOUND THEN
    RAISE EXCEPTION 'owner B revoked company A key';
  END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher can read company keys', (SELECT count(*) FROM public.api_keys), 1);

DO $$
BEGIN
  INSERT INTO public.api_keys (tenant_id, name, key_prefix, key_hash, scopes, rate_limit_per_minute, created_by)
  VALUES (
    '00000000-0000-4000-8000-0000000000b1',
    'Dispatcher key',
    'tv_live_bbbb',
    repeat('ef', 32),
    ARRAY['loads:read']::text[],
    60,
    auth.uid()
  );
  RAISE EXCEPTION 'dispatcher created an API key';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin sees company A key', (SELECT count(*) FROM public.api_keys WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 1);

UPDATE public.api_plan_settings
SET api_enabled = false
WHERE plan_tier = 'solo';

SELECT public._dashve_test_expect('platform admin can update plan access', (SELECT count(*) FROM public.api_plan_settings WHERE plan_tier = 'solo' AND api_enabled = false), 1);

RESET ROLE;
SET LOCAL ROLE service_role;

INSERT INTO public.api_key_usage_logs (tenant_id, api_key_id, method, path, status_code)
SELECT '00000000-0000-4000-8000-0000000000b1', id, 'GET', '/api/v1/loads', 200
FROM public.api_keys
WHERE key_prefix = 'tv_live_9f2a';

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B cannot see company A usage', (SELECT count(*) FROM public.api_key_usage_logs), 0);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A sees their usage log', (SELECT count(*) FROM public.api_key_usage_logs), 1);

ROLLBACK;
