-- Tenant isolation and role visibility for public.notifications.
-- Apply the auth stub, tenant migrations, user access,
-- 20261219160000_create_notifications.sql, and
-- 20261220140000_notifications_driver_alerts_and_dismiss.sql first. Rolls back.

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

INSERT INTO public.notifications (id, tenant_id, user_id, type, title, body, href, dedupe_key) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', NULL, 'trial_ending', 'Free trial ends in 3 days', 'Upgrade now to keep your account active.', '/users/profile?tab=subscription', 'trial-ending:sub_a:2027-01-01'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b1', NULL, 'system', 'Maintenance window', 'Tevu will be briefly unavailable tonight.', NULL, NULL),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'message', 'Dispatch', 'Your rate confirmation is ready.', NULL, NULL),
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'message', 'Owner A', 'Please send the BOL.', NULL, NULL),
  ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000b1', NULL, 'message', 'Yard', 'Gate code changed.', NULL, NULL),
  ('00000000-0000-4000-8000-0000000000c6', '00000000-0000-4000-8000-0000000000b2', NULL, 'plan_upgraded', 'Plan upgraded to Fleet', 'Your subscription is now active on Fleet ($39.99/mo).', '/users/profile?tab=subscription', 'plan-upgraded:sub_b:price_solo:price_fleet'),
  ('00000000-0000-4000-8000-0000000000c7', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'system', 'Load assigned', 'A new load is ready for pickup.', NULL, NULL),
  ('00000000-0000-4000-8000-0000000000c8', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'system', 'Owner task', 'Review the settlement.', NULL, NULL);

DO $duplicate$
BEGIN
  INSERT INTO public.notifications (tenant_id, type, title, body, dedupe_key)
  VALUES ('00000000-0000-4000-8000-0000000000b1', 'trial_ending', 'Duplicate', 'Should not insert.', 'trial-ending:sub_a:2027-01-01');
  RAISE EXCEPTION 'duplicate dedupe key was stored';
EXCEPTION
  WHEN unique_violation THEN
    NULL;
END
$duplicate$;

SELECT public._dashve_test_expect(
  'authenticated can delete notifications',
  (
    SELECT count(*)
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'notifications'
      AND grantee = 'authenticated'
      AND privilege_type = 'DELETE'
  ),
  1
);

SELECT public._dashve_test_expect(
  'notifications delete policy exists',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notifications'
      AND policyname = 'notifications_delete_visible'
  ),
  1
);

SELECT public._dashve_test_expect(
  'notifications rls is forced',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'notifications'
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  1
);

-- Owner A sees tenant A billing, both system rows they can read, their message, and the shared message.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A sees five of their notifications', (SELECT count(*) FROM public.notifications), 5);
SELECT public._dashve_test_expect('owner A sees the trial alert', (SELECT count(*) FROM public.notifications WHERE type = 'trial_ending'), 1);
SELECT public._dashve_test_expect('owner A cannot see tenant B', (SELECT count(*) FROM public.notifications WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._dashve_test_expect('owner A cannot see the driver message', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c4'), 0);
SELECT public._dashve_test_expect('owner A cannot see the driver system alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c7'), 0);

UPDATE public.notifications
SET read = true
WHERE id = '00000000-0000-4000-8000-0000000000c6';

SELECT public._dashve_test_expect('owner A update of tenant B matched nothing', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c6' AND read), 0);

UPDATE public.notifications
SET read = true, read_at = now()
WHERE id = '00000000-0000-4000-8000-0000000000c1';

SELECT public._dashve_test_expect('owner A can mark their trial alert read', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c1' AND read AND read_at IS NOT NULL), 1);

DO $owner_title$
BEGIN
  UPDATE public.notifications
  SET title = 'Changed'
  WHERE id = '00000000-0000-4000-8000-0000000000c2';
  RAISE EXCEPTION 'owner changed a notification title';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_title$;

DO $owner_insert$
BEGIN
  INSERT INTO public.notifications (tenant_id, type, title, body)
  VALUES ('00000000-0000-4000-8000-0000000000b1', 'system', 'Nope', 'Owners cannot insert.');
  RAISE EXCEPTION 'owner inserted a notification';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_insert$;

RESET ROLE;

GRANT INSERT ON TABLE public.notifications TO authenticated;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $owner_trigger$
BEGIN
  INSERT INTO public.notifications (tenant_id, type, title, body)
  VALUES ('00000000-0000-4000-8000-0000000000b1', 'system', 'Nope', 'Trigger should reject this.');
  RAISE EXCEPTION 'notification trigger allowed an owner insert';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('only the service role can create notifications' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'expected notification insert trigger, got: %', SQLERRM;
    END IF;
END
$owner_trigger$;

RESET ROLE;

REVOKE INSERT ON TABLE public.notifications FROM authenticated;

SELECT public._dashve_test_expect_text(
  'owner title update did not stick',
  (SELECT title FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c2'),
  'Maintenance window'
);

SELECT public._dashve_test_expect(
  'owner A did not mark tenant B read',
  (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c6' AND read),
  0
);

-- Company driver sees system alerts addressed to them or the tenant, plus their messages. Never billing.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver sees system alerts and messages', (SELECT count(*) FROM public.notifications), 4);
SELECT public._dashve_test_expect('driver sees two system alerts', (SELECT count(*) FROM public.notifications WHERE type = 'system'), 2);
SELECT public._dashve_test_expect('driver sees no billing alerts', (SELECT count(*) FROM public.notifications WHERE type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')), 0);
SELECT public._dashve_test_expect('driver cannot see the owner message', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c3'), 0);
SELECT public._dashve_test_expect('driver cannot see the owner system alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c8'), 0);

UPDATE public.notifications
SET read = true, read_at = now()
WHERE id = '00000000-0000-4000-8000-0000000000c2';

UPDATE public.notifications
SET read = false, read_at = NULL
WHERE id = '00000000-0000-4000-8000-0000000000c1';

RESET ROLE;

SELECT public._dashve_test_expect(
  'driver can mark a system alert read',
  (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c2' AND read AND read_at IS NOT NULL),
  1
);

SELECT public._dashve_test_expect(
  'driver could not change a billing alert',
  (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c1' AND read),
  1
);

-- Dispatcher sees the shared system alert and the shared message, never billing or another user's rows.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher sees the shared system alert and the shared message', (SELECT count(*) FROM public.notifications), 2);
SELECT public._dashve_test_expect('dispatcher sees the system alert', (SELECT count(*) FROM public.notifications WHERE type = 'system'), 1);
SELECT public._dashve_test_expect('dispatcher sees the yard message', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 1);
SELECT public._dashve_test_expect('dispatcher sees no billing alerts', (SELECT count(*) FROM public.notifications WHERE type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')), 0);

RESET ROLE;

-- Owner B cannot read or update tenant A.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees only tenant B', (SELECT count(*) FROM public.notifications), 1);
SELECT public._dashve_test_expect_text('owner B sees the plan upgrade', (SELECT title FROM public.notifications), 'Plan upgraded to Fleet');

UPDATE public.notifications
SET read = true, read_at = now()
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';

UPDATE public.notifications
SET read = true, read_at = now()
WHERE id = '00000000-0000-4000-8000-0000000000c6';

SELECT public._dashve_test_expect('owner B can mark their own alert read', (SELECT count(*) FROM public.notifications WHERE read), 1);

RESET ROLE;

SELECT public._dashve_test_expect(
  'owner B did not mark tenant A rows read',
  (SELECT count(*) FROM public.notifications WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1' AND id NOT IN ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c2') AND read),
  0
);

-- Platform super admin sees every tenant.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin sees every notification', (SELECT count(*) FROM public.notifications), 8);

UPDATE public.notifications
SET read = true, read_at = now()
WHERE id = '00000000-0000-4000-8000-0000000000c4';

SELECT public._dashve_test_expect('platform admin can mark another tenant message read', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c4' AND read), 1);

RESET ROLE;

-- Dismiss deletes only a visible row. Billing and the other tenant stay.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DELETE FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c7';
DELETE FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c2';
DELETE FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c1';
DELETE FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c8';
DELETE FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c6';

RESET ROLE;

SELECT public._dashve_test_expect('driver dismissed their system alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c7'), 0);
SELECT public._dashve_test_expect('driver dismissed the tenant system alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c2'), 0);
SELECT public._dashve_test_expect('driver could not delete a billing alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c1'), 1);
SELECT public._dashve_test_expect('driver could not delete another user system alert', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c8'), 1);
SELECT public._dashve_test_expect('driver could not delete tenant B', (SELECT count(*) FROM public.notifications WHERE id = '00000000-0000-4000-8000-0000000000c6'), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DELETE FROM public.notifications WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';

RESET ROLE;

SELECT public._dashve_test_expect(
  'owner B deleted no tenant A rows',
  (SELECT count(*) FROM public.notifications WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  5
);

SET LOCAL ROLE anon;

DO $anon$
BEGIN
  PERFORM 1 FROM public.notifications;
  RAISE EXCEPTION 'anon read notifications';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

RESET ROLE;

SET LOCAL ROLE service_role;

INSERT INTO public.notifications (tenant_id, type, title, body, dedupe_key)
VALUES ('00000000-0000-4000-8000-0000000000b2', 'trial_started', '14-day free trial started', 'Welcome to Tevu! Your free trial runs through Jan 1, 2027.', 'trial-started:sub_b:2027-01-01');

SELECT public._dashve_test_expect('service role can insert a notification', (SELECT count(*) FROM public.notifications WHERE dedupe_key = 'trial-started:sub_b:2027-01-01'), 1);

RESET ROLE;

ROLLBACK;
