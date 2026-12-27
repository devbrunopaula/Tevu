-- Read receipts stay inside the conversation and the tenant. Rolls back.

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

SELECT public._dashve_test_expect(
  'marked_unread is a required boolean',
  (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'chat_read_state'
      AND column_name = 'marked_unread'
      AND data_type = 'boolean'
      AND is_nullable = 'NO'
      AND column_default = 'false'
  ),
  1
);

SELECT public._dashve_test_expect(
  'peer read policy is tenant and conversation scoped',
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'chat_read_state'
      AND policyname = 'chat_read_state_select_peer'
      AND cmd = 'SELECT'
      AND COALESCE(qual, '') ILIKE '%peer_user_id%'
      AND COALESCE(qual, '') ILIKE '%user_tenant_ids%'
      AND COALESCE(qual, '') ILIKE '%is_chat_participant%'
      AND COALESCE(qual, '') ILIKE '%chat_tenant_matches%'
  ),
  1
);

SELECT public._dashve_test_expect(
  'chat_read_state is published for realtime',
  (
    SELECT count(*)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_read_state'
  ),
  1
);

SELECT public._dashve_test_expect_text(
  'chat_read_state replica identity is full',
  (
    SELECT relation.relreplident::text
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'chat_read_state'
  ),
  'f'
);

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test', '{"full_name":"Dispatcher A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a6', 'driver-b@dashve.test', '{"full_name":"Driver B"}'::jsonb);

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a-receipts'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b-receipts');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a6', 'driver', 'active');

CREATE TEMP TABLE _ids (
  key text PRIMARY KEY,
  id uuid
);

GRANT ALL ON TABLE _ids TO anon, authenticated, service_role;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO _ids (key, id)
SELECT 'conversation', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000a2'
);

SELECT public._dashve_test_expect(
  'owner A sees their cursor and the peer cursor',
  (SELECT count(*) FROM public.chat_read_state),
  2
);

SELECT public._dashve_test_expect(
  'the driver row names owner A as the peer',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND peer_user_id = '00000000-0000-4000-8000-0000000000a1'
      AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
      AND marked_unread = false
  ),
  1
);

UPDATE public.chat_read_state
SET last_read_at = timestamptz '2026-12-19 15:42:00+00'
WHERE user_id = '00000000-0000-4000-8000-0000000000a1';

UPDATE public.chat_read_state
SET marked_unread = true
WHERE user_id = '00000000-0000-4000-8000-0000000000a1';

SELECT public._dashve_test_expect(
  'marking unread leaves the read cursor in place',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a1'
      AND marked_unread = true
      AND last_read_at = timestamptz '2026-12-19 15:42:00+00'
  ),
  1
);

UPDATE public.chat_read_state
SET last_read_at = timestamptz '1999-01-01 00:00:00+00'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'owner A could not rewrite the driver read cursor',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND last_read_at IS NULL
  ),
  1
);

UPDATE public.chat_read_state
SET last_read_at = timestamptz '2026-12-19 16:05:00+00',
    marked_unread = false
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

SELECT public._dashve_test_expect(
  'driver A still sees owner A read time after the unread flag',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a1'
      AND peer_user_id = '00000000-0000-4000-8000-0000000000a2'
      AND last_read_at = timestamptz '2026-12-19 15:42:00+00'
      AND marked_unread = true
  ),
  1
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'owner A sees the driver read receipt',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND last_read_at = timestamptz '2026-12-19 16:05:00+00'
  ),
  1
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'a third member of tenant A cannot read the pair read state',
  (SELECT count(*) FROM public.chat_read_state),
  0
);

DO $third_insert$
BEGIN
  INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id, peer_user_id)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a3',
    '00000000-0000-4000-8000-0000000000a1'
  FROM _ids
  WHERE key = 'conversation';
  RAISE EXCEPTION 'dispatcher A wrote the pair read state';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$third_insert$;

UPDATE public.chat_read_state
SET marked_unread = false;

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'dispatcher A could not clear the unread flag',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a1'
      AND marked_unread = true
  ),
  1
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees no tenant A read state', (SELECT count(*) FROM public.chat_read_state), 0);

DO $owner_b_insert$
BEGIN
  INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id, peer_user_id)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a4',
    '00000000-0000-4000-8000-0000000000a2'
  FROM _ids
  WHERE key = 'conversation';
  RAISE EXCEPTION 'owner B wrote tenant A read state';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_b_insert$;

UPDATE public.chat_read_state
SET last_read_at = timestamptz '2001-01-01 00:00:00+00',
    marked_unread = false;

INSERT INTO _ids (key, id)
SELECT 'conversation-b', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b2',
  '00000000-0000-4000-8000-0000000000a6'
);

SELECT public._dashve_test_expect('owner B sees only the tenant B cursors', (SELECT count(*) FROM public.chat_read_state), 2);
SELECT public._dashve_test_expect(
  'owner B still cannot see tenant A',
  (SELECT count(*) FROM public.chat_read_state WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  0
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'owner A cannot read tenant B read state',
  (SELECT count(*) FROM public.chat_read_state WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);

SELECT public._dashve_test_expect(
  'owner A still sees the tenant A cursors',
  (SELECT count(*) FROM public.chat_read_state WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  2
);

SELECT public._dashve_test_expect(
  'owner B did not change tenant A',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND last_read_at = timestamptz '2026-12-19 16:05:00+00'
      AND marked_unread = false
  ),
  1
);

DO $owner_a_cross$
BEGIN
  INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id)
  SELECT
    '00000000-0000-4000-8000-0000000000b2',
    id,
    '00000000-0000-4000-8000-0000000000a1'
  FROM _ids
  WHERE key = 'conversation-b';
  RAISE EXCEPTION 'owner A wrote tenant B read state';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_a_cross$;

RESET ROLE;

ROLLBACK;
