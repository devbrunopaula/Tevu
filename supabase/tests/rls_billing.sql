-- tenant_billing RLS: owners read their row, other roles see none, writes stay service-role.
-- Apply bootstrap, tenant migrations, 20261219040000_tenant_stripe_billing.sql,
-- and 20270103170000_in_app_tenant_billing.sql first.
-- Rolls back. Run only against a disposable database.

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

SET LOCAL ROLE service_role;

INSERT INTO public.tenant_billing (tenant_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan, status, trial_end, current_period_end, cancel_at_period_end)
VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'cus_tenant_a', 'sub_tenant_a', 'price_solo', 'solo', 'trialing', '2026-12-31 00:00:00+00', '2027-01-14 00:00:00+00', false),
  ('00000000-0000-4000-8000-0000000000b2', 'cus_tenant_b', NULL, NULL, NULL, 'active', NULL, NULL, false)
ON CONFLICT (tenant_id) DO UPDATE
SET
  stripe_customer_id = EXCLUDED.stripe_customer_id,
  stripe_subscription_id = EXCLUDED.stripe_subscription_id,
  stripe_price_id = EXCLUDED.stripe_price_id,
  plan = EXCLUDED.plan,
  status = EXCLUDED.status,
  trial_end = EXCLUDED.trial_end,
  current_period_end = EXCLUDED.current_period_end,
  cancel_at_period_end = EXCLUDED.cancel_at_period_end;

RESET ROLE;

SELECT public._dashve_test_expect_text(
  'service role saved tenant A customer',
  (SELECT stripe_customer_id FROM public.tenant_billing WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  'cus_tenant_a'
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A still reads only tenant A', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('owner A sees one billing row', (SELECT count(*) FROM public.tenant_billing), 1);
SELECT public._dashve_test_expect_text(
  'owner A sees their Stripe customer',
  (SELECT stripe_customer_id FROM public.tenant_billing),
  'cus_tenant_a'
);

DO $owner_write$
BEGIN
  UPDATE public.tenant_billing SET status = 'active' WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'owner updated tenant billing';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_write$;

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver still reads their tenant', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('driver sees no billing rows', (SELECT count(*) FROM public.tenant_billing), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher sees no billing rows', (SELECT count(*) FROM public.tenant_billing), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees one billing row', (SELECT count(*) FROM public.tenant_billing), 1);
SELECT public._dashve_test_expect_text(
  'owner B sees only their Stripe customer',
  (SELECT stripe_customer_id FROM public.tenant_billing),
  'cus_tenant_b'
);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin sees both billing rows', (SELECT count(*) FROM public.tenant_billing), 2);

DO $admin_write$
BEGIN
  UPDATE public.tenant_billing SET stripe_customer_id = 'cus_blocked' WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'platform admin updated tenant billing';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$admin_write$;

RESET ROLE;

SET LOCAL ROLE service_role;

UPDATE public.tenant_billing
SET status = 'active', cancel_at_period_end = true
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';

DO $bad_status$
BEGIN
  UPDATE public.tenant_billing
  SET status = 'suspended'
  WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'invalid subscription status was stored';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_status$;

DO $duplicate_customer$
BEGIN
  UPDATE public.tenant_billing
  SET stripe_customer_id = 'cus_tenant_a'
  WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2';
  RAISE EXCEPTION 'duplicate stripe customer id was stored';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$duplicate_customer$;

RESET ROLE;

SELECT public._dashve_test_expect_text(
  'service role can change subscription status',
  (SELECT status FROM public.tenant_billing WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  'active'
);

SET LOCAL ROLE anon;

DO $anon_billing$
BEGIN
  PERFORM 1 FROM public.tenant_billing;
  RAISE EXCEPTION 'anon read tenant billing';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_billing$;

RESET ROLE;

ROLLBACK;
