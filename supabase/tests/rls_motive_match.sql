-- Isolation for Motive match-review tables.
-- Prerequisites: marketplace, TMS feeds, source locks, loads, and 20271229160000.

BEGIN;

INSERT INTO public.motive_match_reviews (tenant_id, kind, motive_id, reason, label, candidates) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'truck', '11', 'ambiguous', '101', '[]'::jsonb),
  ('00000000-0000-4000-8000-0000000000b2', 'driver', '22', 'ambiguous', 'Pat', '[]'::jsonb),
  ('00000000-0000-4000-8000-0000000000b3', 'truck', '33', 'move', '303', '[]'::jsonb);

INSERT INTO public.motive_hos_violations (tenant_id, motive_violation_id, name) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'v-1', 'Drive'),
  ('00000000-0000-4000-8000-0000000000b2', 'v-2', 'Shift'),
  ('00000000-0000-4000-8000-0000000000b3', 'v-3', 'Cycle');

SELECT public._motive_feed_expect(
  'match tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('motive_match_reviews', 'motive_vehicle_moves', 'motive_hos_violations')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  3
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('owner A sees company A match reviews', (SELECT count(*) FROM public.motive_match_reviews), 1);
SELECT public._motive_feed_expect(
  'owner A cannot see company B match reviews',
  (SELECT count(*) FROM public.motive_match_reviews WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);
SELECT public._motive_feed_expect('owner A sees company A hos violations', (SELECT count(*) FROM public.motive_hos_violations), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('owner B sees only company B match reviews', (SELECT count(*) FROM public.motive_match_reviews), 1);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT public._motive_feed_expect('leased-on owner cannot see match reviews', (SELECT count(*) FROM public.motive_match_reviews), 0);
SELECT public._motive_feed_expect('leased-on owner cannot see hos violations', (SELECT count(*) FROM public.motive_hos_violations), 0);

RESET ROLE;
ROLLBACK;
