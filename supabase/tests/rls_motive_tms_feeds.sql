-- Tenant isolation for Motive TMS feed tables.
-- Apply the same prerequisites as the marketplace RLS test, then
-- 20271229120000_motive_tms_feeds.sql.

BEGIN;

CREATE FUNCTION public._motive_feed_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a3', 'driver-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'owner-c@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier, operating_mode) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-motive-feeds', 'fleet', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-motive-feeds', 'enterprise', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b3', 'Company C Freight', 'company-c-motive-feeds', 'solo', 'leased_on');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000a5', 'tenant_owner', 'active');

INSERT INTO public.motive_driver_links (tenant_id, motive_driver_id, first_name, last_name, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '101', 'Ada', 'Owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '202', 'Bea', 'Other', 'active'),
  ('00000000-0000-4000-8000-0000000000b3', '303', 'Cara', 'Leased', 'active');

INSERT INTO public.vehicle_live_locations (tenant_id, motive_vehicle_id, lat, lon, located_at, vehicle_number) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '11', 32.7, -96.8, now(), 'T1'),
  ('00000000-0000-4000-8000-0000000000b2', '22', 33.7, -84.3, now(), 'T2'),
  ('00000000-0000-4000-8000-0000000000b3', '33', 29.7, -95.3, now(), 'T3');

INSERT INTO public.motive_available_time (tenant_id, motive_driver_id, drive_seconds, shift_seconds, cycle_seconds) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '101', 3600, 7200, 14400),
  ('00000000-0000-4000-8000-0000000000b2', '202', 1800, 3600, 7200);

INSERT INTO public.motive_driving_periods (tenant_id, motive_period_id, duration_seconds) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'p1', 1200),
  ('00000000-0000-4000-8000-0000000000b2', 'p2', 600);

INSERT INTO public.equipment_fault_alerts (tenant_id, motive_fault_id, code_label, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'f1', 'P203F', 'open'),
  ('00000000-0000-4000-8000-0000000000b2', 'f2', 'P0101', 'open');

SELECT public._motive_feed_expect(
  'motive feed tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN (
        'motive_driver_links',
        'vehicle_live_locations',
        'motive_available_time',
        'motive_driving_periods',
        'equipment_fault_alerts'
      )
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  5
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._motive_feed_expect('owner A sees company A locations', (SELECT count(*) FROM public.vehicle_live_locations), 1);
SELECT public._motive_feed_expect(
  'owner A cannot see company B locations',
  (SELECT count(*) FROM public.vehicle_live_locations WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);
SELECT public._motive_feed_expect('owner A sees company A driver links', (SELECT count(*) FROM public.motive_driver_links), 1);
SELECT public._motive_feed_expect('owner A sees company A fault alerts', (SELECT count(*) FROM public.equipment_fault_alerts), 1);
SELECT public._motive_feed_expect('owner A sees company A available time', (SELECT count(*) FROM public.motive_available_time), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('owner B sees only company B locations', (SELECT count(*) FROM public.vehicle_live_locations), 1);
SELECT public._motive_feed_expect(
  'owner B cannot read company A locations',
  (SELECT count(*) FROM public.vehicle_live_locations WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  0
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('leased-on owner cannot see motive locations', (SELECT count(*) FROM public.vehicle_live_locations), 0);
SELECT public._motive_feed_expect('leased-on owner cannot see motive drivers', (SELECT count(*) FROM public.motive_driver_links), 0);

RESET ROLE;
COMMIT;
