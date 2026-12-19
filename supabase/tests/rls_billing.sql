-- Billing column privileges, the owner/admin view, and the service-role write guard.
-- Apply bootstrap, the tenant migrations, and 20261219040000_tenant_stripe_billing.sql first.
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

UPDATE public.tenants
SET
  stripe_customer_id = 'cus_tenant_a',
  stripe_subscription_id = 'sub_tenant_a',
  stripe_price_id = 'price_solo',
  subscription_status = 'trialing',
  trial_ends_at = '2026-12-31 00:00:00+00',
  current_period_end = '2027-01-14 00:00:00+00',
  cancel_at_period_end = false
WHERE id = '00000000-0000-4000-8000-0000000000b1';

UPDATE public.tenants
SET stripe_customer_id = 'cus_tenant_b', subscription_status = 'active'
WHERE id = '00000000-0000-4000-8000-0000000000b2';

RESET ROLE;

SELECT public._dashve_test_expect_text(
  'service role saved tenant A customer',
  (SELECT stripe_customer_id FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'cus_tenant_a'
);

-- Owner A reads billing through the view and cannot select the base columns.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A still reads only tenant A', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect_text(
  'owner A still reads the tenant name',
  (SELECT name FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'Tenant A Freight'
);
SELECT public._dashve_test_expect('owner A sees one billing row', (SELECT count(*) FROM public.tenant_billing), 1);
SELECT public._dashve_test_expect_text(
  'owner A sees their Stripe customer',
  (SELECT stripe_customer_id FROM public.tenant_billing),
  'cus_tenant_a'
);

DO $owner_column$
BEGIN
  PERFORM stripe_customer_id FROM public.tenants;
  RAISE EXCEPTION 'owner read billing column on public.tenants';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_column$;

RESET ROLE;

-- Driver and dispatcher see no billing rows.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver still reads their tenant', (SELECT count(*) FROM public.tenants), 1);
SELECT public._dashve_test_expect('driver sees no billing rows', (SELECT count(*) FROM public.tenant_billing), 0);

DO $driver_column$
BEGIN
  PERFORM stripe_customer_id FROM public.tenants;
  RAISE EXCEPTION 'driver read billing column on public.tenants';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$driver_column$;

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher sees no billing rows', (SELECT count(*) FROM public.tenant_billing), 0);

RESET ROLE;

-- Owner B cannot see tenant A's customer.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees one billing row', (SELECT count(*) FROM public.tenant_billing), 1);
SELECT public._dashve_test_expect_text(
  'owner B sees only their Stripe customer',
  (SELECT stripe_customer_id FROM public.tenant_billing),
  'cus_tenant_b'
);

RESET ROLE;

-- Platform admin can read every billing row and rename a tenant, but cannot write Stripe columns.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin sees both billing rows', (SELECT count(*) FROM public.tenant_billing), 2);

UPDATE public.tenants
SET name = 'Tenant A Renamed'
WHERE id = '00000000-0000-4000-8000-0000000000b1';

SELECT public._dashve_test_expect_text(
  'platform admin can still rename a tenant',
  (SELECT name FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'Tenant A Renamed'
);

INSERT INTO public.tenants (name, slug) VALUES ('Tenant C Freight', 'tenant-c');

SELECT public._dashve_test_expect('platform admin can still insert a tenant', (SELECT count(*) FROM public.tenants), 3);

DO $admin_column$
BEGIN
  UPDATE public.tenants
  SET stripe_customer_id = 'cus_blocked'
  WHERE id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'platform admin updated stripe billing without a column grant';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('permission denied' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'expected column permission denied, got: %', SQLERRM;
    END IF;
END
$admin_column$;

RESET ROLE;

GRANT UPDATE (stripe_customer_id) ON TABLE public.tenants TO authenticated;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $admin_trigger$
BEGIN
  UPDATE public.tenants
  SET stripe_customer_id = 'cus_blocked'
  WHERE id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'billing trigger allowed a platform admin to write Stripe state';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('only the service role can update Stripe billing state' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'expected billing trigger, got: %', SQLERRM;
    END IF;
END
$admin_trigger$;

RESET ROLE;

REVOKE UPDATE (stripe_customer_id) ON TABLE public.tenants FROM authenticated;

SELECT public._dashve_test_expect_text(
  'failed admin writes left the Stripe customer in place',
  (SELECT stripe_customer_id FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'cus_tenant_a'
);

SET LOCAL ROLE service_role;

UPDATE public.tenants
SET subscription_status = 'active', cancel_at_period_end = true
WHERE id = '00000000-0000-4000-8000-0000000000b1';

DO $bad_status$
BEGIN
  UPDATE public.tenants
  SET subscription_status = 'suspended'
  WHERE id = '00000000-0000-4000-8000-0000000000b1';
  RAISE EXCEPTION 'invalid subscription status was stored';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_status$;

DO $duplicate_customer$
BEGIN
  UPDATE public.tenants
  SET stripe_customer_id = 'cus_tenant_a'
  WHERE id = '00000000-0000-4000-8000-0000000000b2';
  RAISE EXCEPTION 'duplicate stripe customer id was stored';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$duplicate_customer$;

RESET ROLE;

SELECT public._dashve_test_expect_text(
  'service role can change subscription status',
  (SELECT subscription_status FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'),
  'active'
);

SELECT public._dashve_test_expect(
  'service role can set cancel_at_period_end',
  (SELECT count(*) FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1' AND cancel_at_period_end),
  1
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

DO $anon_tenants$
BEGIN
  PERFORM 1 FROM public.tenants;
  RAISE EXCEPTION 'anon read tenants';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_tenants$;

RESET ROLE;

ROLLBACK;
