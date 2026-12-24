-- Tenant isolation for GPS breadcrumbs and IFTA trip odometers.
-- Apply auth stub, tenants, user access, and
-- 20271227120000_create_gps_breadcrumbs.sql first.

BEGIN;

CREATE FUNCTION public._gps_test_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-gps', 'fleet'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-gps', 'enterprise');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

INSERT INTO public.gps_breadcrumbs (id, tenant_id, vehicle_id, lat, lng, recorded_at, source) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', '101', 32.7767, -96.7970, '2026-12-20T12:00:00Z', 'motive'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', '999', 33.7490, -84.3880, '2026-12-20T12:00:00Z', 'samsara');

INSERT INTO public.ifta_trip_odometers (id, tenant_id, log_date, start_odometer, end_odometer, distance_miles, shipping_docs) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', '2026-12-20', 120450, 120862, 412, 'TVU-1042'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b2', '2026-12-20', 200000, 200400, 400, 'SECRET-B');

SELECT public._gps_test_expect(
  'gps tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('gps_breadcrumbs', 'ifta_trip_odometers')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  2
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._gps_test_expect('owner A sees company A breadcrumbs', (SELECT count(*) FROM public.gps_breadcrumbs), 1);
SELECT public._gps_test_expect('owner A cannot see company B breadcrumbs', (SELECT count(*) FROM public.gps_breadcrumbs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._gps_test_expect('owner A sees company A odometers', (SELECT count(*) FROM public.ifta_trip_odometers), 1);

INSERT INTO public.gps_breadcrumbs (tenant_id, vehicle_id, lat, lng, recorded_at, source) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '101', 32.5252, -93.7502, '2026-12-20T16:00:00Z', 'motive');
SELECT public._gps_test_expect('owner A can insert company A breadcrumb', (SELECT count(*) FROM public.gps_breadcrumbs), 2);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._gps_test_expect('owner B sees only company B breadcrumbs', (SELECT count(*) FROM public.gps_breadcrumbs), 1);
SELECT public._gps_test_expect('owner B cannot read company A breadcrumbs', (SELECT count(*) FROM public.gps_breadcrumbs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._gps_test_expect('owner B cannot read company A odometers', (SELECT count(*) FROM public.ifta_trip_odometers WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);

DO $$
BEGIN
  BEGIN
    INSERT INTO public.gps_breadcrumbs (tenant_id, vehicle_id, lat, lng, recorded_at) VALUES
      ('00000000-0000-4000-8000-0000000000b1', '101', 31.0, -90.0, '2026-12-21T12:00:00Z');
    RAISE EXCEPTION 'owner B inserted a company A breadcrumb';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
    WHEN check_violation THEN
      NULL;
  END;
END;
$$;

RESET ROLE;
ROLLBACK;
