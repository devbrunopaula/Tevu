-- Isolation for Motive source-lock tables.
-- Prerequisites: marketplace, TMS feeds, loads, and 20271229140000_motive_source_locks.sql.

BEGIN;

INSERT INTO public.loads (id, tenant_id, load_number, status) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', 'A-1', 'booked'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b2', 'B-1', 'booked'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b3', 'C-1', 'booked');

INSERT INTO public.ifta_load_state_miles (tenant_id, load_id, jurisdiction, miles, source, external_id) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000d1', 'TX', 120.5, 'motive', 'd1:TX'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000d2', 'GA', 80.0, 'motive', 'd2:GA'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000d3', 'OK', 40.0, 'motive', 'd3:OK');

INSERT INTO public.motive_merge_logs (tenant_id, feed, record_table, record_id, external_id, match_key) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'fuel', 'fuel_purchases', '00000000-0000-4000-8000-0000000000d1', 'fuel-1', '2026-12-20|101|TX'),
  ('00000000-0000-4000-8000-0000000000b2', 'ifta', 'ifta_trip_odometers', '00000000-0000-4000-8000-0000000000d2', 'trip-2', '2026-12-20|202|GA');

SELECT public._motive_feed_expect(
  'source lock tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('ifta_load_state_miles', 'motive_merge_logs')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  2
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('owner A sees company A load miles', (SELECT count(*) FROM public.ifta_load_state_miles), 1);
SELECT public._motive_feed_expect(
  'owner A cannot see company B load miles',
  (SELECT count(*) FROM public.ifta_load_state_miles WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);
SELECT public._motive_feed_expect('owner A sees company A merge logs', (SELECT count(*) FROM public.motive_merge_logs), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('owner B sees only company B load miles', (SELECT count(*) FROM public.ifta_load_state_miles), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('leased-on owner cannot see load miles', (SELECT count(*) FROM public.ifta_load_state_miles), 0);
SELECT public._motive_feed_expect('leased-on owner cannot see merge logs', (SELECT count(*) FROM public.motive_merge_logs), 0);

RESET ROLE;
ROLLBACK;
